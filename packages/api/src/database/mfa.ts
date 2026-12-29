import { camelCase, index } from "drizzle-orm/pg-core";

import type { SignInMethod } from "@/models/user/complete-sign-in";

import { core_users } from "./users";

/** A member's authenticator app (TOTP). One row per member. */
export const core_users_mfa = camelCase.table.withRLS("core_users_mfa", t => ({
  userId: t
    .integer()
    .primaryKey()
    .references(() => core_users.id, { onDelete: "cascade" }),
  /** `sealSecret(c, "mfa:<userId>", base32Secret)`. Never returned by any API. */
  totpSecret: t.text().notNull(),
  /** `null` while enrolling: the secret was shown, the first code is not confirmed yet. */
  enabledAt: t.timestamp(),
  /** Last accepted 30 s step: a code is never accepted twice (replay). */
  lastUsedStep: t.bigint({ mode: "number" }),
  /**
   * A sealed secret waiting to replace `totpSecret` ("Change authenticator
   * app"). Sign-in keeps using `totpSecret` until its first code is confirmed.
   */
  pendingTotpSecret: t.text(),
  /** Wrong authenticator codes since the last accepted one, on any sign-in or prompt. */
  failedAttempts: t.integer().notNull().default(0),
  /** Authenticator codes are refused until then. Recovery codes and passkeys still work. */
  lockedUntil: t.timestamp(),
  createdAt: t.timestamp().notNull().defaultNow(),
}));

/** Single-use recovery codes, stored as SHA-256 digests. */
export const core_users_mfa_recovery_codes = camelCase.table.withRLS(
  "core_users_mfa_recovery_codes",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    /** SHA-256 of the code: codes carry 50 bits of entropy, so no slow hash is needed. */
    codeHash: t.varchar({ length: 64 }).notNull().unique(),
    usedAt: t.timestamp(),
  }),
  t => [index("core_users_mfa_recovery_codes_user_id_idx").on(t.userId)],
);

/**
 * A sign-in waiting for its second factor: the first factor was accepted, no
 * session exists yet. Single use, expires after 5 minutes or 5 wrong codes.
 *
 * With `rotationSecret` it is the step after that: the member proved an
 * imported authenticator and has 10 minutes to confirm the new one.
 */
export const core_mfa_challenges = camelCase.table.withRLS(
  "core_mfa_challenges",
  t => ({
    id: t.serial().primaryKey(),
    tokenHash: t.varchar({ length: 64 }).notNull().unique(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    admin: t.boolean().notNull(),
    method: t.varchar({ length: 16 }).$type<SignInMethod>().notNull(),
    /** Bound to the device cookie: a token stolen into another browser is useless. */
    deviceBindingHash: t.varchar({ length: 64 }).notNull(),
    attempts: t.integer().notNull().default(0),
    /** The new authenticator's secret, sealed like `core_users_mfa.totpSecret`. */
    rotationSecret: t.text(),
    /** `core_users.authRevision` when the first factor was accepted. */
    authRevision: t.integer().notNull().default(0),
    expiresAt: t.timestamp().notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("core_mfa_challenges_expires_at_idx").on(t.expiresAt)],
);
