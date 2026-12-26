import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  camelCase,
  check,
  foreignKey,
  index,
  primaryKey,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type {
  RoleGrantEndReason,
  RoleGrantSlot,
  RoleGrantSource,
} from "@/lib/shared/role-automation";
import type {
  SsoOperationIntent,
  SsoProfileField,
} from "@/lib/shared/sso-profile";

import { emailMailboxKey } from "@/lib/email-mailbox-key";
import {
  ROLE_GRANT_END_REASONS,
  ROLE_GRANT_SLOTS,
  ROLE_GRANT_SOURCES,
} from "@/lib/shared/role-automation";
import {
  SSO_OPERATION_INTENTS,
  SSO_PROFILE_FIELDS,
} from "@/lib/shared/sso-profile";
import {
  USER_FIRST_NAME_MAX_LENGTH,
  USER_HEADLINE_MAX_LENGTH,
  USER_LAST_NAME_MAX_LENGTH,
  USER_PHONE_MAX_LENGTH,
} from "@/lib/user-personal-information";

import { core_files } from "./files";
import { core_languages } from "./languages";
import { core_roles } from "./roles";

/**
 * What an authenticator that came with an imported account still needs:
 *
 * - `required`: the member has to replace it, and nothing starts a session.
 * - `completed`: they proved the old one and confirmed a new one.
 * - `reset`: it was removed on purpose, before or after that.
 */
export const MFA_ROTATION_STATES = ["required", "completed", "reset"] as const;

export type MfaRotationState = (typeof MFA_ROTATION_STATES)[number];

// Inlined, because a CHECK constraint's DDL cannot carry bind parameters.
const inList = (values: readonly string[]): SQL =>
  sql
    .join(
      values.map(value => sql`${value}`),
      sql`, `,
    )
    .inlineParams();

export const core_users = camelCase.table.withRLS(
  "core_users",
  t => ({
    id: t.serial().primaryKey(),
    nameCode: t.varchar({ length: 255 }).notNull().unique(),
    name: t.varchar({ length: 255 }).notNull().unique(),
    email: t.varchar({ length: 255 }).notNull().unique(),
    firstName: t.varchar({ length: USER_FIRST_NAME_MAX_LENGTH }),
    lastName: t.varchar({ length: USER_LAST_NAME_MAX_LENGTH }),
    phone: t.varchar({ length: USER_PHONE_MAX_LENGTH }),
    headline: t.varchar({ length: USER_HEADLINE_MAX_LENGTH }),
    showRealName: t.boolean().notNull().default(false),
    password: t.varchar(),
    createdAt: t.timestamp().notNull().defaultNow(),
    newsletter: t.boolean().notNull().default(false),
    avatarColor: t.varchar({ length: 6 }).notNull(),
    emailVerified: t.boolean().notNull().default(false),
    roleId: t
      .integer()
      .references(() => core_roles.id)
      .notNull(),
    birthday: t.timestamp(),
    timeZone: t.varchar({ length: 64 }),
    /** The sign-up IP; cleared after `users.ipRetentionDays`. */
    ipAddress: t.varchar({ length: 40 }),
    language: t
      .varchar({ length: 32 })
      .notNull()
      .default("en")
      .references(() => core_languages.code, {
        onDelete: "set default",
      }),
    avatarId: t.integer().references((): AnyPgColumn => core_files.id, {
      onDelete: "set null",
    }),
    coverId: t.integer().references((): AnyPgColumn => core_files.id, {
      onDelete: "set null",
    }),
    lastSeenAt: t.timestamp(),
    hideOnlineStatus: t.boolean().notNull().default(false),
    autoTranslateContent: t.boolean(),
    // Sum of the points of reactions this user's content received.
    reputation: t.integer().notNull().default(0),
    /** Other members may follow this member. */
    allowFollowers: t.boolean().notNull().default(true),
    /** Everyone may see who follows this member and whom they follow. */
    showFollows: t.boolean().notNull().default(true),
    // Active rows of `core_user_follows`, kept in the follow's transaction.
    followersCount: t.integer().notNull().default(0),
    followingCount: t.integer().notNull().default(0),
    /**
     * Goes up when an account hold is placed or released, so a sign-in or a
     * link that began before cannot finish after. Server-only: never select it
     * into anything a client gets.
     */
    authRevision: t.integer().notNull().default(0),
    /**
     * `null` unless an authenticator was imported with the account. Kept here,
     * not with the authenticator, so one that went missing still blocks every
     * session. Server-only, like `authRevision`.
     */
    mfaRotationState: t.varchar({ enum: MFA_ROTATION_STATES, length: 16 }),
  }),
  t => [
    check(
      "core_users_mfa_rotation_state_check",
      sql`${t.mfaRotationState} IN (${inList(MFA_ROTATION_STATES)})`,
    ),
    index("core_users_avatar_id_idx").on(t.avatarId),
    index("core_users_cover_id_idx").on(t.coverId),
    index("core_users_created_at_id_idx").on(t.createdAt, t.id),
    index("core_users_role_id_idx").on(t.roleId),
    index("core_users_reputation_idx").on(t.reputation),
    index("core_users_email_mailbox_idx").on(emailMailboxKey(t.email)),
  ],
);

export const core_users_secondary_roles = camelCase.table.withRLS(
  "core_users_secondary_roles",
  t => ({
    userId: t
      .integer()
      .references(() => core_users.id, {
        onDelete: "cascade",
      })
      .notNull(),
    roleId: t
      .integer()
      .references(() => core_roles.id, {
        onDelete: "cascade",
      })
      .notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
    /**
     * The temporary grant that added this role, so its expiry removes exactly
     * this row. `null` for a role staff assigned for good.
     */
    grantId: t
      .integer()
      .references((): AnyPgColumn => core_users_role_grants.id, {
        onDelete: "set null",
      }),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.roleId] }),
    index("core_users_secondary_roles_role_id_idx").on(t.roleId),
    index("core_users_secondary_roles_grant_id_idx").on(t.grantId),
  ],
);

/**
 * A role a member holds for a while: given by staff or by a promotion rule
 * with a duration. `core_users.roleId` and
 * `core_users_secondary_roles` stay the source of truth for permissions; a
 * grant remembers why the role is there and how to undo it.
 */
export const core_users_role_grants = camelCase.table.withRLS(
  "core_users_role_grants",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    roleId: t
      .integer()
      .references(() => core_roles.id, { onDelete: "cascade" })
      .notNull(),
    slot: t
      .varchar({ enum: ROLE_GRANT_SLOTS, length: 16 })
      .$type<RoleGrantSlot>()
      .notNull(),
    source: t
      .varchar({ enum: ROLE_GRANT_SOURCES, length: 16 })
      .$type<RoleGrantSource>()
      .notNull(),
    /** The promotion rule id behind the grant. */
    sourceRef: t.varchar({ length: 64 }),
    /**
     * Primary grants only: the role restored when the grant ends. Staff and
     * permanent promotions change this "base role" while the grant runs.
     */
    previousRoleId: t.integer().references(() => core_roles.id, {
      onDelete: "set null",
    }),
    note: t.varchar({ length: 500 }),
    startsAt: t.timestamp().notNull().defaultNow(),
    /** `null` never expires. */
    expiresAt: t.timestamp(),
    /** When the "expires soon" reminder went out, so it goes out once. */
    remindedAt: t.timestamp(),
    createdById: t.integer().references((): AnyPgColumn => core_users.id, {
      onDelete: "set null",
    }),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    endedAt: t.timestamp(),
    endReason: t
      .varchar({ enum: ROLE_GRANT_END_REASONS, length: 16 })
      .$type<RoleGrantEndReason>(),
    endedById: t.integer().references((): AnyPgColumn => core_users.id, {
      onDelete: "set null",
    }),
  }),
  t => [
    // One running grant per member and role: a second one extends it.
    uniqueIndex("core_users_role_grants_active_role_unique")
      .on(t.userId, t.roleId)
      .where(sql`"endedAt" IS NULL`),
    // One running temporary primary role per member.
    uniqueIndex("core_users_role_grants_active_primary_unique")
      .on(t.userId)
      .where(sql`"endedAt" IS NULL AND "slot" = 'primary'`),
    index("core_users_role_grants_due_idx")
      .on(t.expiresAt)
      .where(sql`"endedAt" IS NULL`),
    index("core_users_role_grants_user_idx").on(t.userId, t.createdAt),
    index("core_users_role_grants_role_idx").on(t.roleId),
    index("core_users_role_grants_created_at_id_idx").on(t.createdAt, t.id),
  ],
);

export const core_users_sso = camelCase.table.withRLS(
  "core_users_sso",
  t => ({
    userId: t
      .integer()
      .references(() => core_users.id, {
        onDelete: "cascade",
      })
      .notNull(),
    providerId: t.varchar({ length: 255 }).notNull(),
    providerAccountId: t.varchar({ length: 255 }).notNull(),
    providerEmail: t.varchar({ length: 255 }),
    providerUsername: t.varchar({ length: 255 }),
    syncOnSignIn: t.boolean().notNull().default(false),
    avatarSourceUrl: t.varchar({ length: 2048 }),
    avatarSha256: t.varchar({ length: 64 }),
    avatarFileId: t.integer().references((): AnyPgColumn => core_files.id, {
      onDelete: "set null",
    }),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    index("core_users_sso_user_id_idx").on(t.userId),
    unique("core_users_sso_provider_account_key").on(
      t.providerId,
      t.providerAccountId,
    ),
    unique("core_users_sso_user_provider_key").on(t.userId, t.providerId),
  ],
);

export const core_users_sso_profile_sources = camelCase.table.withRLS(
  "core_users_sso_profile_sources",
  t => ({
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    field: t.varchar({ length: 32 }).$type<SsoProfileField>().notNull(),
    providerId: t.varchar({ length: 255 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.field] }),
    foreignKey({
      name: "core_users_sso_profile_sources_connection_fkey",
      columns: [t.userId, t.providerId],
      foreignColumns: [core_users_sso.userId, core_users_sso.providerId],
    }).onDelete("cascade"),
    check(
      "core_users_sso_profile_sources_field_check",
      sql`${t.field} IN (${inList(SSO_PROFILE_FIELDS)})`,
    ),
  ],
);

export const core_users_sso_operations = camelCase.table.withRLS(
  "core_users_sso_operations",
  t => ({
    id: t.serial().primaryKey(),
    tokenHash: t.varchar({ length: 64 }).unique(),
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    providerId: t.varchar({ length: 255 }).notNull(),
    intent: t.varchar({ length: 16 }).$type<SsoOperationIntent>().notNull(),
    fields: t
      .varchar({ length: 32 })
      .$type<SsoProfileField>()
      .array()
      .notNull()
      .default(sql`'{}'::varchar[]`),
    providerAccountId: t.varchar({ length: 255 }),
    preview: t.jsonb().$type<{
      avatarUrl: null | string;
      firstName: null | string;
      lastName: null | string;
    }>(),
    codeVerifier: t.varchar({ length: 128 }),
    nonce: t.varchar({ length: 128 }),
    /** `core_users.authRevision` when the round trip began. */
    authRevision: t.integer().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
  }),
  t => [
    index("core_users_sso_operations_user_provider_idx").on(
      t.userId,
      t.providerId,
    ),
    index("core_users_sso_operations_expires_at_idx").on(t.expiresAt),
    check(
      "core_users_sso_operations_intent_check",
      sql`${t.intent} IN (${inList(SSO_OPERATION_INTENTS)})`,
    ),
  ],
);

/**
 * A sign-in round trip to a provider: single use, short-lived, bound to the
 * browser that started it (`bindingHash` is the hash of an HttpOnly cookie)
 * and to one provider. Holds the PKCE verifier and OIDC nonce until the
 * callback consumes the row.
 */
export const core_sso_attempts = camelCase.table.withRLS(
  "core_sso_attempts",
  t => ({
    id: t.serial().primaryKey(),
    stateHash: t.varchar({ length: 64 }).notNull().unique(),
    bindingHash: t.varchar({ length: 64 }).notNull(),
    providerId: t.varchar({ length: 255 }).notNull(),
    codeVerifier: t.varchar({ length: 128 }).notNull(),
    nonce: t.varchar({ length: 128 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
  }),
  t => [index("core_sso_attempts_expires_at_idx").on(t.expiresAt)],
);

/**
 * A provider identity that authenticated but brought no trustworthy email.
 * Waits, server-side, for the visitor to open the confirmation link emailed
 * to the address they chose, before an account is created or linked. Single
 * use; the browser holds only the token whose hash is `tokenHash`, in an
 * HttpOnly cookie, and the email holds the one hashed as `confirmHash`.
 */
export const core_sso_pending = camelCase.table.withRLS(
  "core_sso_pending",
  t => ({
    id: t.serial().primaryKey(),
    tokenHash: t.varchar({ length: 64 }).notNull().unique(),
    providerId: t.varchar({ length: 255 }).notNull(),
    providerAccountId: t.varchar({ length: 255 }).notNull(),
    providerUsername: t.varchar({ length: 255 }),
    profile: t.jsonb().$type<{
      avatarUrl: null | string;
      firstName: null | string;
      lastName: null | string;
    }>(),
    email: t.varchar({ length: 255 }),
    confirmHash: t.varchar({ length: 64 }),
    confirmExpiresAt: t.timestamp(),
    confirmSends: t.integer().notNull().default(0),
    confirmSentAt: t.timestamp(),
    /** When the provider round trip began, not when this row was written. */
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
  }),
  t => [index("core_sso_pending_expires_at_idx").on(t.expiresAt)],
);

export const core_users_confirm_emails = camelCase.table.withRLS(
  "core_users_confirm_emails",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .references(() => core_users.id, {
        onDelete: "cascade",
      })
      .notNull(),
    token: t.varchar({ length: 100 }).notNull().unique(),
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
    ipAddress: t.varchar({ length: 40 }).notNull(),
  }),
);

export const core_users_forgot_password = camelCase.table.withRLS(
  "core_users_forgot_password",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .references(() => core_users.id, {
        onDelete: "cascade",
      })
      .notNull()
      .unique(),
    token: t.varchar({ length: 100 }).notNull().unique(),
    ipAddress: t.varchar({ length: 40 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
  }),
);

/** One shared sign-in budget per canonical address, including unknown addresses. */
export const core_password_attempts = camelCase.table.withRLS(
  "core_password_attempts",
  t => ({
    identifier: t.varchar({ length: 64 }).primaryKey(),
    attempts: t.integer().notNull(),
    retryAt: t.timestamp().notNull(),
    expiresAt: t.timestamp().notNull(),
  }),
  t => [index("core_password_attempts_expires_at_idx").on(t.expiresAt)],
);

/** One immutable slice of a temporary grant per purchased operation. */
export const core_role_contributions = camelCase.table.withRLS(
  "core_role_contributions",
  t => ({
    key: t.text().primaryKey(),
    grantId: t.integer().notNull(),
    userId: t.integer().notNull(),
    roleId: t.integer().notNull(),
    days: t.integer().notNull(),
    previousEnd: t.timestamp(),
    startsAt: t.timestamp().notNull(),
    endsAt: t.timestamp().notNull(),
    reversedAt: t.timestamp(),
  }),
  t => [index("core_role_contributions_grant_idx").on(t.grantId)],
);
