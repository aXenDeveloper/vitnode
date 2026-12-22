import { sql } from "drizzle-orm";
import { camelCase, index } from "drizzle-orm/pg-core";

import type { AccountHoldReason } from "@/lib/shared/account-holds";

import {
  ACCOUNT_HOLD_NOTE_MAX_LENGTH,
  ACCOUNT_HOLD_REASONS,
} from "@/lib/shared/account-holds";

import { core_users } from "./users";

/** Who placed or released a hold: a staff member, or trusted server code. */
export const ACCOUNT_HOLD_SOURCES = ["staff", "system"] as const;

export type AccountHoldSource = (typeof ACCOUNT_HOLD_SOURCES)[number];

/**
 * A hold that stops a member from authenticating by any method, while the
 * account, its content and its linked identities stay. Active while it is not
 * released and `expiresAt` is empty or ahead; ended rows stay as history.
 * Written only by `lib/account-holds`.
 *
 * The rows go with the account when it is erased, note included. Erasing the
 * staff member who placed or released one only clears that reference; `source`
 * still tells staff from the system.
 */
export const core_user_account_holds = camelCase.table.withRLS(
  "core_user_account_holds",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    reason: t
      .varchar({ enum: ACCOUNT_HOLD_REASONS, length: 32 })
      .$type<AccountHoldReason>()
      .notNull(),
    /** For staff only. Never in a public response, event or audit entry. */
    note: t.varchar({ length: ACCOUNT_HOLD_NOTE_MAX_LENGTH }),
    source: t.varchar({ enum: ACCOUNT_HOLD_SOURCES, length: 16 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
    createdById: t.integer().references(() => core_users.id, {
      onDelete: "set null",
    }),
    /** `null` holds the account until somebody releases it. */
    expiresAt: t.timestamp(),
    releasedAt: t.timestamp(),
    releasedById: t.integer().references(() => core_users.id, {
      onDelete: "set null",
    }),
    releaseSource: t.varchar({ enum: ACCOUNT_HOLD_SOURCES, length: 16 }),
  }),
  t => [
    // No unique index on the reason: an expired hold keeps `releasedAt` empty,
    // and a new one must be able to replace it.
    index("core_user_account_holds_unreleased_idx")
      .on(t.userId)
      .where(sql`${t.releasedAt} IS NULL`),
    index("core_user_account_holds_user_id_idx").on(t.userId, t.createdAt),
  ],
);
