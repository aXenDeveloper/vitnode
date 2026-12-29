import type { Context } from "hono";

import { and, asc, count, eq, gt, inArray, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type {
  SsoOperationIntent,
  SsoProfileField,
} from "@/lib/shared/sso-profile";

import { core_users_passkeys } from "@/database/passkeys";
import {
  core_users,
  core_users_sso,
  core_users_sso_operations,
  core_users_sso_profile_sources as profileSources,
} from "@/database/users";
import { isForeignKeyViolation } from "@/lib/db-errors";
import { SSO_PROFILE_FIELDS } from "@/lib/shared/sso-profile";
import { forEachSqlBatch } from "@/lib/sql-batches";

export interface SsoConnectionRecord {
  avatarFileId: null | number;
  avatarSha256: null | string;
  avatarSourceUrl: null | string;
  createdAt: Date;
  providerAccountId: string;
  providerEmail: null | string;
  providerId: string;
  providerUsername: null | string;
  syncOnSignIn: boolean;
  userId: number;
}

export interface SsoProfileSourceRecord {
  field: SsoProfileField;
  providerId: string;
}

export interface SsoProfileValues {
  avatarUrl: null | string;
  firstName: null | string;
  lastName: null | string;
}

export interface SsoOperationRecord {
  /** The account's auth revision when the operation began. */
  authRevision: number;
  /** The PKCE verifier of the provider round trip this operation started. */
  codeVerifier?: null | string;
  expiresAt: Date;
  fields: SsoProfileField[];
  intent: SsoOperationIntent;
  /** The OpenID Connect nonce of that round trip. */
  nonce?: null | string;
  preview: null | SsoProfileValues;
  providerAccountId: null | string;
  providerId: string;
  tokenHash: null | string;
  userId: number;
}

export interface SsoSignInFacts {
  hasPassword: boolean;
  otherSsoProviderIds: string[];
  passkeys: number;
}

export interface SsoAccountProfile {
  avatarId: null | number;
  email: string;
  firstName: null | string;
  id: number;
  lastName: null | string;
  name: string;
  roleId: number;
}

export type SsoLinkOutcome =
  | "already_linked"
  | "linked"
  | "provider_in_use"
  | "taken";

export type SsoDisconnectOutcome = "blocked" | "disconnected" | "not_found";

export type SsoPreferencesOutcome = "not_connected" | "saved";

export interface SsoPreferencesChange {
  sources: Partial<Record<SsoProfileField, null | string>>;
  sync: Record<string, boolean>;
  userId: number;
}

/**
 * Runs first in the transaction of a write to a member's connections or
 * profile, and throws to stop it - for an account on hold.
 */
export type SsoWriteGuard = (
  tx: Omit<Context["var"]["db"], "$client">,
) => Promise<unknown>;

export interface SsoConnectionStore {
  clearSources: (args: {
    fields: SsoProfileField[];
    userId: number;
  }) => Promise<SsoProfileField[]>;
  consumeOperation: (tokenHash: string) => Promise<null | SsoOperationRecord>;
  deleteExpiredOperations: (now: Date) => Promise<void>;
  disconnect: (
    args: {
      canDisconnect: (facts: SsoSignInFacts) => boolean;
      providerId: string;
      userId: number;
    },
    guard?: SsoWriteGuard,
  ) => Promise<SsoDisconnectOutcome>;
  findConnection: (args: {
    providerId: string;
    userId: number;
  }) => Promise<null | SsoConnectionRecord>;
  findPreview: (args: {
    now: Date;
    providerId: string;
    userId: number;
  }) => Promise<null | SsoOperationRecord>;
  link: (
    values: {
      providerAccountId: string;
      providerEmail: null | string;
      providerId: string;
      providerUsername: null | string;
      userId: number;
    },
    guard?: SsoWriteGuard,
  ) => Promise<SsoLinkOutcome>;
  listConnections: (userId: number) => Promise<SsoConnectionRecord[]>;
  listSources: (userId: number) => Promise<SsoProfileSourceRecord[]>;
  readAccount: (userId: number) => Promise<null | SsoAccountProfile>;
  recordAvatar: (
    args: {
      fileId: number;
      providerId: string;
      sha256: string;
      sourceUrl: string;
      userId: number;
    },
    guard?: SsoWriteGuard,
  ) => Promise<void>;
  recordSignIn: (
    args: {
      providerEmail: null | string;
      providerId: string;
      providerUsername: null | string;
      userId: number;
    },
    guard?: SsoWriteGuard,
  ) => Promise<void>;
  saveOperation: (
    values: SsoOperationRecord,
    guard?: SsoWriteGuard,
  ) => Promise<void>;
  savePreferences: (
    change: SsoPreferencesChange,
    guard?: SsoWriteGuard,
  ) => Promise<SsoPreferencesOutcome>;
  savePreview: (
    values: SsoOperationRecord,
    guard?: SsoWriteGuard,
  ) => Promise<void>;
  signInFacts: (
    userId: number,
  ) => Promise<Omit<SsoSignInFacts, "otherSsoProviderIds">>;
  takePreview: (args: {
    now: Date;
    providerId: string;
    userId: number;
  }) => Promise<null | SsoOperationRecord>;
  writeNames: (
    args: {
      userId: number;
      values: Partial<Pick<SsoProfileValues, "firstName" | "lastName">>;
    },
    guard?: SsoWriteGuard,
  ) => Promise<void>;
}

type Db = Context["var"]["db"];

/** Who owns a provider account, after {@link claimSsoIdentity}. */
export type SsoClaim =
  /** `ownerId` is the other member. */
  | { outcome: "taken"; ownerId: number }
  | { outcome: Exclude<SsoLinkOutcome, "taken"> };

const operationColumns = {
  authRevision: core_users_sso_operations.authRevision,
  codeVerifier: core_users_sso_operations.codeVerifier,
  expiresAt: core_users_sso_operations.expiresAt,
  fields: core_users_sso_operations.fields,
  intent: core_users_sso_operations.intent,
  nonce: core_users_sso_operations.nonce,
  preview: core_users_sso_operations.preview,
  providerAccountId: core_users_sso_operations.providerAccountId,
  providerId: core_users_sso_operations.providerId,
  tokenHash: core_users_sso_operations.tokenHash,
  userId: core_users_sso_operations.userId,
};

const connectionColumns = {
  avatarFileId: core_users_sso.avatarFileId,
  avatarSha256: core_users_sso.avatarSha256,
  avatarSourceUrl: core_users_sso.avatarSourceUrl,
  createdAt: core_users_sso.createdAt,
  providerAccountId: core_users_sso.providerAccountId,
  providerEmail: core_users_sso.providerEmail,
  providerId: core_users_sso.providerId,
  providerUsername: core_users_sso.providerUsername,
  syncOnSignIn: core_users_sso.syncOnSignIn,
  userId: core_users_sso.userId,
};

const connectionOf = (userId: number, providerId: string) =>
  and(
    eq(core_users_sso.userId, userId),
    eq(core_users_sso.providerId, providerId),
  );

const operationOf = (userId: number, providerId: string) =>
  and(
    eq(core_users_sso_operations.userId, userId),
    eq(core_users_sso_operations.providerId, providerId),
  );

const previewOf = (userId: number, providerId: string) =>
  and(
    operationOf(userId, providerId),
    eq(core_users_sso_operations.intent, "preview"),
  );

const activePreviewOf = (userId: number, providerId: string, now: Date) =>
  and(
    previewOf(userId, providerId),
    gt(core_users_sso_operations.expiresAt, now),
  );

const countPasskeys = async (db: Pick<Db, "select">, userId: number) => {
  const [row] = await db
    .select({ value: count() })
    .from(core_users_passkeys)
    .where(eq(core_users_passkeys.userId, userId));
  return row?.value ?? 0;
};

const sourcesOf = (userId: number, fields: SsoProfileField[]) =>
  and(eq(profileSources.userId, userId), inArray(profileSources.field, fields));

const excluded = alias(profileSources, "excluded");

type NewConnection = typeof core_users_sso.$inferInsert;

const existingClaim = async (
  tx: Pick<Db, "select">,
  { providerAccountId, providerId, userId }: NewConnection,
): Promise<null | SsoClaim> => {
  const [owner] = await tx
    .select({ userId: core_users_sso.userId })
    .from(core_users_sso)
    .where(
      and(
        eq(core_users_sso.providerId, providerId),
        eq(core_users_sso.providerAccountId, providerAccountId),
      ),
    )
    .limit(1);
  if (owner) {
    return owner.userId === userId
      ? { outcome: "already_linked" }
      : { outcome: "taken", ownerId: owner.userId };
  }

  const [own] = await tx
    .select({ userId: core_users_sso.userId })
    .from(core_users_sso)
    .where(connectionOf(userId, providerId))
    .limit(1);

  return own ? { outcome: "provider_in_use" } : null;
};

/**
 * Connects a provider account to a member, or says why not. It never moves or
 * replaces a connection, and `tx` stays usable whatever the outcome. The caller
 * decides who may do this: lock the member's row first in the same transaction.
 */
export const claimSsoIdentity = async (
  tx: Pick<Db, "insert" | "select">,
  values: NewConnection,
): Promise<SsoClaim> => {
  const known = await existingClaim(tx, values);
  if (known) return known;

  // Somebody else may be claiming the same provider account right now, which
  // the check above can't see. This waits for them.
  const inserted = await tx
    .insert(core_users_sso)
    .values(values)
    .onConflictDoNothing()
    .returning({ userId: core_users_sso.userId });
  if (inserted.length > 0) return { outcome: "linked" };

  const claimedMeanwhile = await existingClaim(tx, values);
  if (claimedMeanwhile) return claimedMeanwhile;

  // Their connection is gone again. Postgres names any other conflict.
  await tx.insert(core_users_sso).values(values);

  return { outcome: "linked" };
};

export const drizzleSsoConnectionStore = (db: Db): SsoConnectionStore => ({
  clearSources: async ({ fields, userId }) => {
    if (fields.length === 0) return [];

    const rows = await db
      .delete(profileSources)
      .where(sourcesOf(userId, fields))
      .returning({ field: profileSources.field });

    return rows.map(row => row.field);
  },

  consumeOperation: async tokenHash => {
    const [row] = await db
      .delete(core_users_sso_operations)
      .where(eq(core_users_sso_operations.tokenHash, tokenHash))
      .returning(operationColumns);

    return row ?? null;
  },

  deleteExpiredOperations: async now => {
    await db
      .delete(core_users_sso_operations)
      .where(lte(core_users_sso_operations.expiresAt, now));
  },

  disconnect: async ({ canDisconnect, providerId, userId }, guard) =>
    await db.transaction(async tx => {
      await guard?.(tx);
      const [user] = await tx
        .select({ password: core_users.password })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .for("update");

      if (!user) return "not_found";

      const connections = await tx
        .select({ providerId: core_users_sso.providerId })
        .from(core_users_sso)
        .where(eq(core_users_sso.userId, userId));
      const others = new Set(connections.map(row => row.providerId));
      if (!others.delete(providerId)) return "not_found";

      const allowed = canDisconnect({
        hasPassword: !!user.password,
        otherSsoProviderIds: [...others],
        passkeys: await countPasskeys(tx, userId),
      });
      if (!allowed) return "blocked";

      await tx
        .delete(core_users_sso_operations)
        .where(operationOf(userId, providerId));
      await tx.delete(core_users_sso).where(connectionOf(userId, providerId));

      return "disconnected";
    }),

  findConnection: async ({ providerId, userId }) => {
    const [row] = await db
      .select(connectionColumns)
      .from(core_users_sso)
      .where(connectionOf(userId, providerId))
      .limit(1);

    return row ?? null;
  },

  findPreview: async ({ now, providerId, userId }) => {
    const [row] = await db
      .select(operationColumns)
      .from(core_users_sso_operations)
      .where(activePreviewOf(userId, providerId, now))
      .limit(1);

    return row ?? null;
  },

  link: async (values, guard) =>
    await db.transaction(async tx => {
      await guard?.(tx);

      return (await claimSsoIdentity(tx, values)).outcome;
    }),

  listConnections: async userId =>
    await db
      .select(connectionColumns)
      .from(core_users_sso)
      .where(eq(core_users_sso.userId, userId))
      .orderBy(asc(core_users_sso.createdAt)),

  listSources: async userId =>
    await db
      .select({
        field: profileSources.field,
        providerId: profileSources.providerId,
      })
      .from(profileSources)
      .where(eq(profileSources.userId, userId)),

  readAccount: async userId => {
    const [row] = await db
      .select({
        avatarId: core_users.avatarId,
        email: core_users.email,
        firstName: core_users.firstName,
        id: core_users.id,
        lastName: core_users.lastName,
        name: core_users.name,
        roleId: core_users.roleId,
      })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    return row ?? null;
  },

  recordAvatar: async (
    { fileId, providerId, sha256, sourceUrl, userId },
    guard,
  ) => {
    await db.transaction(async tx => {
      await guard?.(tx);
      await tx
        .update(core_users_sso)
        .set({
          avatarFileId: fileId,
          avatarSha256: sha256,
          avatarSourceUrl: sourceUrl,
        })
        .where(connectionOf(userId, providerId));
    });
  },

  recordSignIn: async (
    { providerEmail, providerId, providerUsername, userId },
    guard,
  ) => {
    const changes = {
      ...(providerEmail === null ? {} : { providerEmail }),
      ...(providerUsername === null ? {} : { providerUsername }),
    };
    if (Object.keys(changes).length === 0) return;

    await db.transaction(async tx => {
      await guard?.(tx);
      await tx
        .update(core_users_sso)
        .set(changes)
        .where(connectionOf(userId, providerId));
    });
  },

  savePreferences: async ({ sources, sync, userId }, guard) => {
    try {
      await db.transaction(async tx => {
        await guard?.(tx);
        await forEachSqlBatch(Object.keys(sync), 2, async ids => {
          const enabled = ids.filter(id => sync[id]);
          await tx
            .update(core_users_sso)
            .set({ syncOnSignIn: inArray(core_users_sso.providerId, enabled) })
            .where(
              and(
                eq(core_users_sso.userId, userId),
                inArray(core_users_sso.providerId, ids),
              ),
            );
        });

        const clear: SsoProfileField[] = [];
        const rows: (typeof profileSources.$inferInsert)[] = [];
        for (const field of SSO_PROFILE_FIELDS) {
          const providerId = sources[field];
          if (providerId === null) clear.push(field);
          else if (providerId !== undefined)
            rows.push({ field, providerId, userId });
        }
        if (clear.length) {
          await tx.delete(profileSources).where(sourcesOf(userId, clear));
        }
        if (rows.length) {
          await tx
            .insert(profileSources)
            .values(rows)
            .onConflictDoUpdate({
              set: { createdAt: new Date(), providerId: excluded.providerId },
              target: [profileSources.userId, profileSources.field],
            });
        }
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) return "not_connected";

      throw error;
    }

    return "saved";
  },

  saveOperation: async (values, guard) => {
    await db.transaction(async tx => {
      await guard?.(tx);
      await tx.insert(core_users_sso_operations).values(values);
    });
  },

  savePreview: async (values, guard) => {
    await db.transaction(async tx => {
      await guard?.(tx);
      await tx
        .delete(core_users_sso_operations)
        .where(previewOf(values.userId, values.providerId));
      await tx.insert(core_users_sso_operations).values(values);
    });
  },

  signInFacts: async userId => {
    const [[user], passkeys] = await Promise.all([
      db
        .select({ password: core_users.password })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .limit(1),
      countPasskeys(db, userId),
    ]);

    return {
      hasPassword: !!user?.password,
      passkeys,
    };
  },

  takePreview: async ({ now, providerId, userId }) => {
    const [row] = await db
      .delete(core_users_sso_operations)
      .where(activePreviewOf(userId, providerId, now))
      .returning(operationColumns);

    return row ?? null;
  },

  writeNames: async ({ userId, values }, guard) => {
    await db.transaction(async tx => {
      await guard?.(tx);
      await tx.update(core_users).set(values).where(eq(core_users.id, userId));
    });
  },
});
