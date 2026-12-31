import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  core_oauth_attempts as attempts,
  core_users_oauth_grants as grants,
} from "@/database/integrations";
import { createMemoryDb } from "@/tests/memory-db";

import { type IntegrationKey, integrationStore } from "./store";

const first: IntegrationKey = {
  plugin: "forum",
  provider: "discord",
  permission: "guilds",
  fingerprint: "one",
};
const next = { ...first, plugin: "awards" };

const grant = {
  accessToken: "private-access",
  accountId: "discord-account",
  expiresAt: new Date("2031-02-01"),
  refreshToken: "private-refresh",
  scopes: ["identify", "guilds"],
};
const attempt = {
  ownerId: 7,
  provider: first.provider,
  codeVerifier: "private-verifier",
  sessionHash: "session",
  stateHash: "state",
  expiresAt: new Date(Date.now() + 60_000),
};

const setup = () => {
  const { db, rows } = createMemoryDb();
  const store = integrationStore({ get: () => db } as unknown as Context);
  const connect = async (key: IntegrationKey) => {
    await store.withGrant(7, key.provider, async tx => {
      await tx.save(grant);
      await tx.allow(key);
    });
  };

  return { connect, db, rows, store };
};

beforeEach(() => {
  vi.stubEnv("VITNODE_OAUTH_SECRET", "synthetic_test_secret_for_credentials");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("integration storage", () => {
  it("binds sealed tokens to their owner and scopes, with no secrets in listings", async () => {
    const { connect, db, store, rows } = setup();
    await connect(first);
    await expect(
      store.withGrant(7, first.provider, async tx => await tx.get()),
    ).resolves.toEqual(grant);
    expect(JSON.stringify([rows(grants), await store.list(7)])).not.toContain(
      "private-",
    );
    expect((await store.list(7)).grants[0]).toMatchObject({ hasRefresh: true });
    await db.update(grants).set({ ownerId: 8 });
    await expect(
      store.withGrant(8, first.provider, async tx => await tx.get()),
    ).rejects.toThrow("sealed secret");
    await db.update(grants).set({ ownerId: 7, scopes: ["identify", "admin"] });
    await expect(
      store.withGrant(7, first.provider, async tx => await tx.get()),
    ).rejects.toThrow("sealed secret");
  });

  it("rejects account changes and cannot use one plugin's approval for another", async () => {
    const { connect, store } = setup();
    await connect(first);
    await expect(
      store.withGrant(
        7,
        first.provider,
        async tx => await tx.save({ ...grant, accountId: "other" }),
      ),
    ).rejects.toThrow("different account");
    await expect(
      store.withGrant(7, first.provider, async tx => [
        await tx.has(next),
        await tx.get(),
      ]),
    ).resolves.toEqual([false, grant]);
  });

  it("skips remote revocation for a pending callback or a replacement grant by the same owner", async () => {
    const { connect, store } = setup();
    const revoke = vi.fn(async () => {});
    await store.saveAttempt(attempt);
    await store.consumeAttempt(attempt.stateHash);
    await store.revokeIfUnused(first.provider, grant.accountId, revoke);
    expect(revoke).not.toHaveBeenCalled();
    await expect(
      store.withGrant(
        7,
        first.provider,
        async tx => await tx.finishAttempt(attempt.stateHash),
      ),
    ).resolves.toBe(true);
    await connect(first);
    await store.revokeIfUnused(first.provider, grant.accountId, revoke);
    expect(revoke).not.toHaveBeenCalled();
    await store.withGrant(7, first.provider, async tx => {
      await tx.disconnect();
    });
    await store.revokeIfUnused(first.provider, grant.accountId, revoke);
    expect(revoke).toHaveBeenCalledTimes(1);
  });

  it("cancels a claimed callback when consent is revoked during the provider exchange", async () => {
    const { connect, store, rows } = setup();
    await connect(first);
    await store.saveAttempt(attempt);
    expect(JSON.stringify(rows(attempts))).not.toContain(attempt.codeVerifier);
    expect(await store.consumeAttempt(attempt.stateHash)).toMatchObject(
      attempt,
    );
    expect(await store.consumeAttempt(attempt.stateHash)).toBeNull();
    await expect(
      store.withGrant(7, first.provider, async tx => {
        await tx.disconnect();

        return await tx.finishAttempt(attempt.stateHash);
      }),
    ).resolves.toBe(false);
  });

  it("purges expired attempts and what no plugin declares, keeping changed declarations", async () => {
    const { connect, store, rows } = setup();
    await connect(first);
    await connect(next);
    await store.saveAttempt({ ...attempt, expiresAt: new Date(0) });
    await store.reconcile([{ ...first, fingerprint: "changed" }]);
    expect(rows(attempts)).toEqual([]);
    expect(await store.list(7)).toMatchObject({
      grants: [{ provider: first.provider }],
      permissions: [first],
    });
    await store.reconcile([]);
    expect(await store.list(7)).toEqual({ grants: [], permissions: [] });
  });

  it("serializes rotating credentials so only one refresh consumes a refresh token", async () => {
    const { connect, store } = setup();
    await connect(first);
    const refresh = async () =>
      await store.withGrant(7, first.provider, async tx => {
        if ((await tx.get())?.refreshToken !== grant.refreshToken) return false;
        await tx.save({ ...grant, refreshToken: "new" });
        return true;
      });
    expect(
      (await Promise.all([refresh(), refresh()])).filter(Boolean),
    ).toHaveLength(1);
  });
});
