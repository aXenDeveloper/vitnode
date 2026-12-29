import type { Context } from "hono";

import { and, eq, gt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  core_oauth_attempts as attempts,
  core_users_oauth_grants as grants,
  core_users_oauth_permissions as permissions,
} from "@/database/integrations";
import { forEachSqlBatch } from "@/lib/sql-batches";

import { openCredential, sealCredential } from "./crypto";
import { keyOf } from "./registry";

export type IntegrationKey = Omit<typeof permissions.$inferSelect, "ownerId">;
export type IntegrationAttempt = Omit<typeof attempts.$inferSelect, "claimed">;
export interface IntegrationGrant {
  accessToken: string;
  accountId: string;
  expiresAt: Date | null;
  refreshToken: string | null;
  scopes: string[];
}

type Database = Omit<Context["var"]["db"], "$client">;

export interface IntegrationTransaction {
  allow: (key: IntegrationKey) => Promise<void>;
  /** Also cancels outstanding authorizations. */
  disconnect: () => Promise<void>;
  fingerprints: () => Promise<Set<string>>;
  finishAttempt: (stateHash: string) => Promise<boolean>;
  get: () => Promise<IntegrationGrant | null>;
  has: (key: IntegrationKey) => Promise<boolean>;
  save: (grant: IntegrationGrant) => Promise<void>;
}

const tokens = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).nullable(),
});

// Bind both credentials to their account and actual scopes.
const grantPurpose = (
  ownerId: number,
  provider: string,
  grant: Pick<IntegrationGrant, "accountId" | "scopes">,
) =>
  JSON.stringify(["grant", ownerId, provider, grant.accountId, grant.scopes]);

type Declaration = Pick<IntegrationKey, "permission" | "plugin" | "provider">;

const matches = (key: Declaration) =>
  and(
    eq(permissions.plugin, key.plugin),
    eq(permissions.provider, key.provider),
    eq(permissions.permission, key.permission),
  );

const declarationId = ({ plugin, provider, permission }: Declaration) =>
  JSON.stringify([plugin, provider, permission]);

// Cleanup excludes every grant write, while grant writes share that lock and
// only wait for others of the same member and provider.
const lockCleanup = sql`select pg_advisory_xact_lock(7242, 0)`;
const lockGrant = async (tx: Database, ownerId: number, provider: string) => {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(7242, 0)`);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`oauth:${ownerId}:${provider}`}))`,
  );
};

// Serialize starting authorization with remote revocation for the same provider.
// Use the two-key advisory lock space, separate from the grant locks above.
const lockProvider = async (tx: Database, provider: string) => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(7241, hashtext(${provider}))`,
  );
};

const orphaned = sql`not exists (select 1 from ${permissions}
  where ${permissions.ownerId} = ${grants.ownerId} and ${permissions.provider} = ${grants.provider})`;

const grantTransaction = (
  tx: Database,
  ownerId: number,
  provider: string,
): IntegrationTransaction => {
  const owned = (t: typeof grants | typeof permissions | typeof attempts) =>
    and(eq(t.ownerId, ownerId), eq(t.provider, provider));

  return {
    has: async key => {
      const [row] = await tx
        .select({ fingerprint: permissions.fingerprint })
        .from(permissions)
        .where(and(owned(permissions), matches(key)));

      return row?.fingerprint === key.fingerprint;
    },
    fingerprints: async () => {
      const rows = await tx
        .select({ fingerprint: permissions.fingerprint })
        .from(permissions)
        .where(owned(permissions));

      return new Set(rows.map(row => row.fingerprint));
    },
    finishAttempt: async stateHash => {
      const [row] = await tx
        .delete(attempts)
        .where(
          and(
            owned(attempts),
            eq(attempts.stateHash, stateHash),
            eq(attempts.claimed, true),
            gt(attempts.expiresAt, new Date()),
          ),
        )
        .returning({ stateHash: attempts.stateHash });

      return !!row;
    },
    get: async () => {
      const [row] = await tx.select().from(grants).where(owned(grants));
      if (!row) return null;
      const plain = await openCredential(
        grantPurpose(ownerId, provider, row),
        row.sealedTokens,
      );
      const { accessToken, refreshToken } = tokens.parse(JSON.parse(plain));

      return {
        accessToken,
        refreshToken,
        accountId: row.accountId,
        scopes: row.scopes,
        expiresAt: row.expiresAt,
      };
    },
    save: async grant => {
      const sealedTokens = await sealCredential(
        grantPurpose(ownerId, provider, grant),
        JSON.stringify(tokens.parse(grant)),
      );
      const values = {
        sealedTokens,
        hasRefresh: grant.refreshToken !== null,
        scopes: grant.scopes,
        expiresAt: grant.expiresAt,
      };
      const [saved] = await tx
        .insert(grants)
        .values({
          ...values,
          accountId: grant.accountId,
          provider,
          ownerId,
        })
        .onConflictDoUpdate({
          target: [grants.ownerId, grants.provider],
          set: values,
          setWhere: eq(grants.accountId, grant.accountId),
        })
        .returning({ ownerId: grants.ownerId });
      if (!saved)
        throw new Error("The integration belongs to a different account.");
    },
    allow: async key => {
      if (key.provider !== provider)
        throw new Error("The integration belongs to a different provider.");
      await tx
        .insert(permissions)
        .values({ ...keyOf(key), ownerId })
        .onConflictDoUpdate({
          target: [
            permissions.ownerId,
            permissions.provider,
            permissions.plugin,
            permissions.permission,
          ],
          set: { fingerprint: key.fingerprint },
        });
    },
    disconnect: async () => {
      await tx.delete(attempts).where(owned(attempts));
      await tx.delete(permissions).where(owned(permissions));
      await tx.delete(grants).where(owned(grants));
    },
  };
};

/** Server-only. Public listings never read credentials or provider responses. */
export const integrationStore = (c: Context) => {
  const db = c.get("db");

  return {
    list: async (ownerId: number) => {
      const [connected, consents] = await Promise.all([
        db
          .select({
            provider: grants.provider,
            accountId: grants.accountId,
            hasRefresh: grants.hasRefresh,
            scopes: grants.scopes,
            expiresAt: grants.expiresAt,
          })
          .from(grants)
          .where(eq(grants.ownerId, ownerId)),
        db.select().from(permissions).where(eq(permissions.ownerId, ownerId)),
      ]);

      return { grants: connected, permissions: consents.map(keyOf) };
    },
    /** Removes what no installed plugin declares anymore, and expired attempts. */
    reconcile: async (keys: readonly IntegrationKey[]) =>
      await db.transaction(async tx => {
        await tx.execute(lockCleanup);
        await tx.delete(attempts).where(lte(attempts.expiresAt, new Date()));
        // Temporary credential loss can change the fingerprint. Only a
        // declaration absent from the installation is removed here.
        const active = new Set(keys.map(declarationId));
        const stored = await tx
          .selectDistinct({
            plugin: permissions.plugin,
            provider: permissions.provider,
            permission: permissions.permission,
          })
          .from(permissions);
        const stale = stored.filter(key => !active.has(declarationId(key)));
        if (!stale.length) return;
        await forEachSqlBatch(stale, 3, async page => {
          await tx.delete(permissions).where(or(...page.map(matches)));
        });
        await tx.delete(grants).where(orphaned);
      }),
    revokeIfUnused: async (
      provider: string,
      accountId: string,
      revoke: () => Promise<void>,
    ) =>
      await db.transaction(async tx => {
        await lockProvider(tx, provider);
        // An exchange atomically replaces its pending attempt with a grant.
        // Checking attempts first also covers a callback already in flight.
        const [pending] = await tx
          .select({ state: attempts.stateHash })
          .from(attempts)
          .where(
            and(
              eq(attempts.provider, provider),
              gt(attempts.expiresAt, new Date()),
            ),
          )
          .limit(1);
        if (pending) return;
        const [current] = await tx
          .select({ owner: grants.ownerId })
          .from(grants)
          .where(
            and(eq(grants.provider, provider), eq(grants.accountId, accountId)),
          )
          .limit(1);
        if (!current) await revoke();
      }),
    saveAttempt: async (attempt: IntegrationAttempt) => {
      const codeVerifier = await sealCredential(
        `attempt:${attempt.stateHash}`,
        attempt.codeVerifier,
      );
      await db.transaction(async tx => {
        await lockProvider(tx, attempt.provider);
        await lockGrant(tx, attempt.ownerId, attempt.provider);
        await tx.insert(attempts).values({ ...attempt, codeVerifier });
      });
    },
    consumeAttempt: async (
      stateHash: string,
    ): Promise<IntegrationAttempt | null> => {
      const [attempt] = await db
        .update(attempts)
        .set({ claimed: true })
        .where(
          and(
            eq(attempts.stateHash, stateHash),
            eq(attempts.claimed, false),
            gt(attempts.expiresAt, new Date()),
          ),
        )
        .returning();
      if (!attempt) return null;
      const codeVerifier = await openCredential(
        `attempt:${stateHash}`,
        attempt.codeVerifier,
      );

      return { ...attempt, codeVerifier };
    },
    withGrant: async <T>(
      ownerId: number,
      provider: string,
      work: (tx: IntegrationTransaction) => Promise<T>,
    ): Promise<T> =>
      await db.transaction(async tx => {
        await lockGrant(tx, ownerId, provider);

        return await work(grantTransaction(tx, ownerId, provider));
      }),
  };
};

export type IntegrationStore = ReturnType<typeof integrationStore>;
