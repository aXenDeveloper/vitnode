import type { Context } from "hono";

import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

import { createRandomToken } from "@/lib/session-token";
import {
  hashSsoSecret,
  pkceChallengeS256,
  randomSsoSecret,
} from "@/lib/sso-protocol";
import { getRedirectUri, SSO_ATTEMPT_TTL_MS } from "@/models/sso";
import { drizzleSsoConnectionStore } from "@/models/sso-connection-store";

import { covers, denied, linkedIdentity, refreshGrant, usable } from "./client";
import { isIntegrationSecretConfigured } from "./crypto";
import {
  approveAccess,
  emitAccessChange,
  readableGrant,
  removeMemberAccess,
  scopesOf,
  usableIntegrations,
} from "./member-access";
import { IntegrationAuthorizationError } from "./provider";
import { integrationStore } from "./store";

const sessionHash = (c: Context) => {
  const token = getCookie(c, c.get("core").authorization.cookieName);

  return token ? hashSsoSecret(token) : denied();
};

/** What the signed-in member lets plugins do, one provider at a time. */
export const consentService = (c: Context, store = integrationStore(c)) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  const userId = user.id;
  const usableAt = (provider: string) => {
    const items = usableIntegrations(c, provider);
    const adapter = items[0]?.adapter;

    return adapter ? { adapter, items } : denied();
  };

  return {
    list: async () => {
      const [data, links] = await Promise.all([
        store.list(userId),
        drizzleSsoConnectionStore(c.get("db")).listConnections(userId),
      ]);
      const identities = new Map(
        links.map(link => [link.providerId, link.providerAccountId] as const),
      );
      const grants = new Map(data.grants.map(row => [row.provider, row]));
      const declaration = (row: {
        permission: string;
        plugin: string;
        provider: string;
      }) => JSON.stringify([row.provider, row.plugin, row.permission]);
      const consents = new Map(
        data.permissions.map(row => [declaration(row), row.fingerprint]),
      );

      return {
        items: (c.get("core").integrations ?? []).map(item => {
          const { permission, plugin, provider } = item;
          const consent = consents.get(declaration(item));
          const configured = !!item.adapter && isIntegrationSecretConfigured();
          const grant = grants.get(provider);
          const linked = identities.get(provider);

          return {
            permission,
            plugin,
            provider,
            configured,
            active:
              configured &&
              !!grant &&
              consent === item.fingerprint &&
              (!linked || grant.accountId === linked) &&
              covers(grant.scopes, item.scopes) &&
              (usable(grant) || grant.hasRefresh),
            // An older revision counts, so access can be removed even while the
            // provider is missing. Only the exact revision can run.
            consented: consent !== undefined,
          };
        }),
      };
    },
    /**
     * Grants everything plugins need at this provider. Uses the stored
     * credential when it covers them all, and answers with the provider's
     * consent screen otherwise.
     */
    update: async (provider: string) => {
      const { adapter, items } = usableAt(provider);
      const session = sessionHash(c);
      const scopes = scopesOf(items);
      const linked = await linkedIdentity(c, userId, provider);
      const added = await store.withGrant(userId, provider, async tx => {
        const grant = await readableGrant(tx);
        if (
          !grant ||
          (linked && linked !== grant.accountId) ||
          !covers(grant.scopes, scopes)
        )
          return null;
        const valid = await refreshGrant(tx, adapter, grant);
        if (!valid || !covers(valid.scopes, scopes)) return null;
        const approved = await tx.fingerprints();
        const missing = items.filter(item => !approved.has(item.fingerprint));
        // One connection: a transaction runs its queries in order anyway.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        for (const item of missing) await tx.allow(item);

        return missing;
      });
      if (added) {
        for (const item of added) {
          // Events go out one at a time, in order.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await emitAccessChange(c, item, "granted", userId);
        }

        return { url: null };
      }

      const state = "iu_" + createRandomToken();
      const codeVerifier = randomSsoSecret();
      const url = adapter.authorize({
        state,
        codeChallenge: pkceChallengeS256(codeVerifier),
        redirectUri: getRedirectUri(provider),
        scopes,
      });
      await store.saveAttempt({
        provider,
        ownerId: userId,
        sessionHash: session,
        stateHash: hashSsoSecret(state),
        codeVerifier,
        expiresAt: new Date(Date.now() + SSO_ATTEMPT_TTL_MS),
      });

      return { url };
    },
    callback: async ({
      provider,
      state,
      code,
    }: {
      provider: string;
      state: string;
      code?: string;
    }) => {
      const stateHash = hashSsoSecret(state);
      const attempt = await store.consumeAttempt(stateHash);
      if (
        !attempt ||
        attempt.provider !== provider ||
        attempt.ownerId !== userId ||
        attempt.sessionHash !== sessionHash(c) ||
        attempt.expiresAt.getTime() <= Date.now()
      )
        throw new HTTPException(400);
      const { adapter, items } = usableAt(provider);
      const token = code
        ? await adapter
            .exchange({
              code,
              codeVerifier: attempt.codeVerifier,
              redirectUri: getRedirectUri(provider),
            })
            .catch((error: unknown) => {
              if (error instanceof IntegrationAuthorizationError) return null;
              throw error;
            })
        : null;
      const linked = await linkedIdentity(c, userId, provider);
      const result = await store.withGrant(userId, provider, async tx =>
        (await tx.finishAttempt(stateHash)) && token
          ? await approveAccess(tx, { items, linked, token })
          : null,
      );
      for (const item of result?.added ?? []) {
        // Events go out one at a time, in order.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await emitAccessChange(c, item, "granted", userId);
      }

      return { success: result?.complete ?? false };
    },
    /** Take away everything plugins may do with the member's account. */
    remove: async (provider: string) => {
      await removeMemberAccess(c, { provider, userId });

      return { success: true };
    },
  };
};
