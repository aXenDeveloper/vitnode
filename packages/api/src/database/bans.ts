import { camelCase, index, uniqueIndex } from "drizzle-orm/pg-core";

import type { BanKind, BanScope } from "@/lib/moderation/bans";

import { BAN_KINDS, BAN_LIMITS, BAN_SCOPES } from "@/lib/moderation/bans";

import { core_users } from "./users";
import { core_moderation_sanctions } from "./warnings";

/**
 * The ban list: IP addresses or ranges, email addresses and email domains
 * that may not sign up, or with `scope: "all"` also not sign in or write. The
 * active list is small and matched in memory, so `value` stays text instead
 * of a Postgres `cidr`.
 */
export const core_moderation_bans = camelCase.table.withRLS(
  "core_moderation_bans",
  t => ({
    id: t.serial().primaryKey(),
    kind: t.varchar({ enum: BAN_KINDS, length: 16 }).$type<BanKind>().notNull(),
    /**
     * `ip`: normalized CIDR text (`203.0.113.7/32`, `2001:db8::/64`).
     * `email`: `canonicalizeEmail()` output. `email_domain`: lowercase, no `@`.
     */
    value: t.varchar({ length: BAN_LIMITS.valueMaxLength }).notNull(),
    scope: t
      .varchar({ enum: BAN_SCOPES, length: 16 })
      .$type<BanScope>()
      .notNull(),
    /** Staff-only. Never shown to the banned visitor. */
    reason: t.text(),
    /** The suspension this ban was created with ("Suspend and ban"), if any. */
    sanctionId: t.integer().references(() => core_moderation_sanctions.id, {
      onDelete: "set null",
    }),
    hits: t.integer().notNull().default(0),
    lastHitAt: t.timestamp(),
    /** `null` never expires. */
    expiresAt: t.timestamp(),
    createdById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("core_moderation_bans_kind_value_idx").on(t.kind, t.value),
    index("core_moderation_bans_created_at_id_idx").on(t.createdAt, t.id),
    index("core_moderation_bans_sanction_idx").on(t.sanctionId),
  ],
);
