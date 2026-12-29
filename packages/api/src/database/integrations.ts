import { camelCase, foreignKey, index, primaryKey } from "drizzle-orm/pg-core";

import { core_users } from "./users";

/** What plugins may use of a member's account at one provider. `ownerId` is the member. */
export const core_users_oauth_grants = camelCase.table.withRLS(
  "core_users_oauth_grants",
  t => ({
    ownerId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    provider: t.varchar({ length: 255 }).notNull(),
    accountId: t.varchar({ length: 255 }).notNull(),
    scopes: t.text().array().notNull(),
    expiresAt: t.timestamp(),
    sealedTokens: t.text().notNull(),
    hasRefresh: t.boolean().notNull().default(false),
  }),
  t => [
    primaryKey({ columns: [t.ownerId, t.provider] }),
    index("core_oauth_grant_provider_idx").on(t.provider, t.accountId),
  ],
);

export const core_users_oauth_permissions = camelCase.table.withRLS(
  "core_users_oauth_permissions",
  t => ({
    plugin: t.varchar({ length: 255 }).notNull(),
    provider: t.varchar({ length: 255 }).notNull(),
    permission: t.varchar({ length: 255 }).notNull(),
    fingerprint: t.varchar({ length: 64 }).notNull(),
    ownerId: t.integer().notNull(),
  }),
  t => [
    primaryKey({ columns: [t.ownerId, t.provider, t.plugin, t.permission] }),
    index("core_oauth_permission_plugin_idx").on(
      t.plugin,
      t.provider,
      t.permission,
    ),
    foreignKey({
      name: "core_oauth_permission_grant_fkey",
      columns: [t.ownerId, t.provider],
      foreignColumns: [
        core_users_oauth_grants.ownerId,
        core_users_oauth_grants.provider,
      ],
    }).onDelete("cascade"),
  ],
);

/** Claim once before contacting the provider. A revocation can still cancel a claimed attempt. */
export const core_oauth_attempts = camelCase.table.withRLS(
  "core_oauth_attempts",
  t => ({
    provider: t.varchar({ length: 255 }).notNull(),
    stateHash: t.varchar({ length: 64 }).primaryKey(),
    sessionHash: t.varchar({ length: 64 }).notNull(),
    ownerId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    codeVerifier: t.text().notNull(),
    expiresAt: t.timestamp().notNull(),
    claimed: t.boolean().notNull().default(false),
  }),
  t => [
    index("core_oauth_attempts_expires_idx").on(t.expiresAt),
    index("core_oauth_attempts_owner_idx").on(t.ownerId, t.provider),
  ],
);
