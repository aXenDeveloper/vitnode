import { core_users } from "@vitnode/api/database/users";
import { sql } from "drizzle-orm";
import { camelCase, check } from "drizzle-orm/pg-core";

import type { ChatsPreferences, ChatsSettings } from "@/contract/settings";

/** The site's chats settings: one row, or none while the defaults apply. */
export const chats_settings = camelCase.table.withRLS(
  "chats_settings",
  t => ({
    id: t.integer().primaryKey().default(1),
    values: t.jsonb().$type<Partial<ChatsSettings>>().notNull(),
    revision: t.integer().notNull().default(1),
    updatedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [check("chats_settings_singleton_check", sql`${t.id} = 1`)],
);

/**
 * A member's privacy, notification and AI choices; no row means the defaults.
 * What the policy joins on has its own column, the rest is in `values`.
 */
export const chats_preferences = camelCase.table.withRLS(
  "chats_preferences",
  t => ({
    userId: t
      .integer()
      .primaryKey()
      .references(() => core_users.id, { onDelete: "cascade" }),
    allowDirect: t.boolean().notNull().default(true),
    allowInvites: t.boolean().notNull().default(true),
    shareReceipts: t.boolean().notNull().default(true),
    shareTyping: t.boolean().notNull().default(true),
    /** Consent to send private conversations to the site's AI provider. */
    aiPrivate: t.boolean().notNull().default(false),
    /** Consent to use AI on the global chat. */
    aiGlobal: t.boolean().notNull().default(false),
    values: t.jsonb().$type<Partial<ChatsPreferences>>().notNull(),
    /** Grows with every change of an AI choice, so results made before it are void. */
    aiRevision: t.integer().notNull().default(0),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
);
