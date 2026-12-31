import type { Context } from "hono";

import { z } from "zod";

import type { SSOTokenResponse } from "@/models/sso";

import { integrationAccessChangedEvent } from "@/events/integrations";
import { SecretBoxError } from "@/lib/crypto/secret-box";
import { describeError } from "@/lib/error-details";

import type { IntegrationToken } from "./provider";
import type { RegisteredIntegration } from "./registry";

import { asGrant, covers } from "./client";
import { isIntegrationSecretConfigured } from "./crypto";
import {
  type IntegrationKey,
  integrationStore,
  type IntegrationTransaction,
} from "./store";

/** What installed plugins need from a member's account at one provider. */
export const memberIntegrations = (
  c: Context,
  provider: string,
): RegisteredIntegration[] =>
  (c.get("core").integrations ?? []).filter(item => item.provider === provider);

/** The part of {@link memberIntegrations} this server can use. */
export const usableIntegrations = (
  c: Context,
  provider: string,
): RegisteredIntegration[] =>
  isIntegrationSecretConfigured()
    ? memberIntegrations(c, provider).filter(item => item.adapter)
    : [];

export const scopesOf = (items: readonly RegisteredIntegration[]) => [
  ...new Set(items.flatMap(item => item.scopes)),
];

/** The stored credential, or `null` when the server secret can no longer open it. */
export const readableGrant = async (tx: IntegrationTransaction) =>
  await tx.get().catch((error: unknown) => {
    if (error instanceof SecretBoxError) return null;
    throw error;
  });

export const emitAccessChange = async (
  c: Context,
  { plugin, provider, permission }: IntegrationKey,
  action: "granted" | "revoked",
  userId: number,
) => {
  await c.get("events").emit(integrationAccessChangedEvent, {
    action,
    plugin,
    provider,
    permission,
    userId,
  });
};

/**
 * Saves a fresh credential and approves every one of `items` that it covers.
 * Refuses, with `null`, a credential of another provider account, one that
 * covers nothing, and one that would take a working permission away.
 */
export const approveAccess = async (
  tx: IntegrationTransaction,
  {
    items,
    linked,
    token,
  }: {
    /** Everything usable at the provider, see {@link usableIntegrations}. */
    items: readonly RegisteredIntegration[];
    /** The provider account the member signs in with, when there is one. */
    linked: string | undefined;
    token: IntegrationToken;
  },
): Promise<null | { added: RegisteredIntegration[]; complete: boolean }> => {
  const covered = items.filter(item => covers(token.scopes, item.scopes));
  if (!covered.length || (linked && token.providerAccountId !== linked))
    return null;

  let existing = await readableGrant(tx);
  if (existing && existing.accountId !== token.providerAccountId) {
    if (!linked) return null;
    // The member has since connected another account, so this one is unusable.
    await tx.disconnect();
    existing = null;
  }

  const approved = await tx.fingerprints();
  // Another callback may have granted access since this URL was built.
  // Never replace a working credential with one that drops those scopes.
  const previous = existing;
  if (
    previous &&
    items.some(
      item =>
        approved.has(item.fingerprint) &&
        covers(previous.scopes, item.scopes) &&
        !covers(token.scopes, item.scopes),
    )
  )
    return null;

  const added = covered.filter(item => !approved.has(item.fingerprint));
  await tx.save(asGrant(token, existing));
  // One connection: a transaction runs its queries in order anyway.
  // react-doctor-disable-next-line react-doctor/async-await-in-loop
  for (const item of added) await tx.allow(item);

  return { added, complete: covered.length === items.length };
};

/** Scopes to request on top of the sign-in ones, so signing in also updates permissions. */
export const signInScopes = (c: Context, provider: string) =>
  scopesOf(usableIntegrations(c, provider));

const signInToken = z.object({
  access_token: z.string().min(1),
  expires_in: z.int().positive().max(2_147_483_647),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().trim().min(1),
});

/**
 * Keeps the permissions a member granted while signing in or connecting an
 * account. Never fails the sign-in: whatever is missing afterwards stays behind
 * the "Update permissions" button.
 */
export const saveSignInAccess = async (
  c: Context,
  {
    accountId,
    provider,
    token,
    userId,
  }: {
    accountId: string;
    provider: string;
    token: SSOTokenResponse | undefined;
    userId: number;
  },
): Promise<void> => {
  const parsed = signInToken.safeParse(token);
  if (!parsed.success) return;

  try {
    const items = usableIntegrations(c, provider);
    if (!items.length) return;
    const { access_token, expires_in, refresh_token, scope } = parsed.data;
    const result = await integrationStore(c).withGrant(
      userId,
      provider,
      async tx =>
        await approveAccess(tx, {
          items,
          linked: accountId,
          token: {
            accessToken: access_token,
            expiresAt: Date.now() + expires_in * 1000,
            providerAccountId: accountId,
            refreshToken: refresh_token,
            scopes: [...new Set(scope.split(/\s+/))],
          },
        }),
    );
    for (const item of result?.added ?? []) {
      // Events go out one at a time, in order.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await emitAccessChange(c, item, "granted", userId);
    }
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.warn(
      `[vitnode] saving ${provider} permissions after sign-in failed: ${describeError(error)}`,
    );
  }
};

/** Takes every plugin permission of one provider away and revokes its credential. */
export const removeMemberAccess = async (
  c: Context,
  { provider, userId }: { provider: string; userId: number },
): Promise<void> => {
  const items = memberIntegrations(c, provider);
  if (!items.length) return;

  const store = integrationStore(c);
  const { approved, grant } = await store.withGrant(
    userId,
    provider,
    async tx => {
      const state = {
        approved: await tx.fingerprints(),
        grant: isIntegrationSecretConfigured() ? await readableGrant(tx) : null,
      };
      await tx.disconnect();

      return state;
    },
  );
  // The local removal is committed even when the provider is down.
  const adapter = items.find(item => item.adapter)?.adapter;
  if (grant && adapter) {
    await store.revokeIfUnused(provider, grant.accountId, async () => {
      await adapter
        .revoke(grant.refreshToken ?? grant.accessToken)
        .catch((error: unknown) => {
          // oxlint-disable-next-line no-console
          console.warn(
            `[vitnode] revoking the ${provider} access of user ${userId} failed, so the token may still work there: ${describeError(error)}`,
          );
        });
    });
  }
  for (const item of items) {
    if (!approved.has(item.fingerprint)) continue;
    // Events go out one at a time, in order.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await emitAccessChange(c, item, "revoked", userId);
  }
};
