import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import { drizzleSsoConnectionStore } from "@/models/sso-connection-store";

import { isIntegrationSecretConfigured } from "./crypto";
import {
  IntegrationAuthorizationError,
  type IntegrationOperations,
  type IntegrationProvider,
  type IntegrationToken,
} from "./provider";
import {
  integrationStore,
  type IntegrationGrant,
  type IntegrationTransaction,
} from "./store";

export const covers = (
  granted: readonly string[],
  required: readonly string[],
) => {
  const available = new Set(granted);

  return required.every(scope => available.has(scope));
};

export const asGrant = (
  token: IntegrationToken,
  previous: IntegrationGrant | null,
): IntegrationGrant => ({
  accessToken: token.accessToken,
  accountId: token.providerAccountId,
  refreshToken: token.refreshToken ?? previous?.refreshToken ?? null,
  scopes: token.scopes,
  expiresAt: new Date(token.expiresAt),
});

export const linkedIdentity = async (
  c: Context,
  userId: number,
  provider: string,
) =>
  (
    await drizzleSsoConnectionStore(c.get("db")).findConnection({
      userId,
      providerId: provider,
    })
  )?.providerAccountId;

export const denied = (): never => {
  throw new HTTPException(403, { message: "Integration permission required" });
};

export const usable = (grant: Pick<IntegrationGrant, "expiresAt">) =>
  !grant.expiresAt || grant.expiresAt.getTime() > Date.now() + 30_000;

// Run only inside the store's per-owner/provider transaction. A second worker
// observes the freshly rotated credential before attempting another refresh.
export const refreshGrant = async (
  tx: IntegrationTransaction,
  adapter: IntegrationProvider,
  grant: IntegrationGrant,
) => {
  if (usable(grant)) return grant;
  if (grant.refreshToken) {
    try {
      const token = await adapter.refresh(grant.refreshToken);
      if (token.providerAccountId === grant.accountId) {
        const updated = asGrant(token, grant);
        await tx.save(updated);
        return updated;
      }
    } catch (error) {
      if (!(error instanceof IntegrationAuthorizationError)) throw error;
    }
  }
  await tx.disconnect();
  return null;
};

/**
 * Use the current route's declared operations with the signed-in member's own
 * account. The route must authorize its own callers.
 * @throws HTTPException(403) for another plugin, missing consent or an undeclared operation.
 * @example
 * const client = integrationClient(c, manifest.id);
 * const servers = await client.execute("servers", "listGuilds", {});
 */
export const integrationClient = (c: Context, plugin: string) => {
  if (c.get("plugin")?.id !== plugin) return denied();
  const store = integrationStore(c);
  const resolve = (permission: string) => {
    const item = c
      .get("core")
      .integrations?.find(
        entry => entry.plugin === plugin && entry.permission === permission,
      );
    if (!item?.adapter || !isIntegrationSecretConfigured()) return null;
    const ownerId = c.get("user")?.id;
    return ownerId === undefined
      ? null
      : { item, ownerId, adapter: item.adapter };
  };

  return {
    /** Check local consent and grant status without contacting the provider. */
    hasPermission: async (permission: string) => {
      const entry = resolve(permission);
      if (!entry) return false;
      const { item, ownerId } = entry;
      const linked = await linkedIdentity(c, ownerId, item.provider);
      return await store.withGrant(ownerId, item.provider, async tx => {
        if (!(await tx.has(item))) return false;
        const grant = await tx.get();
        return (
          !!grant &&
          (!linked || grant.accountId === linked) &&
          covers(grant.scopes, item.scopes) &&
          (usable(grant) || !!grant.refreshToken)
        );
      });
    },
    /** Run a fixed operation after rechecking consent. Never returns OAuth tokens. */
    execute: async <K extends keyof IntegrationOperations>(
      permission: string,
      name: K,
      input: IntegrationOperations[K]["input"],
    ): Promise<IntegrationOperations[K]["output"]> => {
      const entry = resolve(permission);
      if (!entry || !entry.item.operations.includes(name)) return denied();
      const { item, ownerId, adapter } = entry;
      const operation = adapter.operations[name];
      if (!operation || !covers(item.scopes, operation.scopes)) return denied();
      const linked = await linkedIdentity(c, ownerId, item.provider);
      const current = await store.withGrant(
        ownerId,
        item.provider,
        async tx => {
          if (!(await tx.has(item))) return null;
          const grant = await tx.get();
          if (
            !grant ||
            (linked && grant.accountId !== linked) ||
            !covers(grant.scopes, item.scopes)
          )
            return null;
          return await refreshGrant(tx, adapter, grant);
        },
      );
      if (!current || !covers(current.scopes, item.scopes)) return denied();
      try {
        return (await operation.execute(
          current.accessToken,
          input,
        )) as IntegrationOperations[K]["output"];
      } catch (error) {
        if (!(error instanceof IntegrationAuthorizationError)) throw error;
        await store.withGrant(ownerId, item.provider, async tx => {
          // A stale 401 must never discard a newer grant.
          if ((await tx.get())?.accessToken === current.accessToken) {
            await tx.disconnect();
          }
        });
        return denied();
      }
    },
  };
};
