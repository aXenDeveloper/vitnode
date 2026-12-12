import { camelCase, uniqueIndex } from "drizzle-orm/pg-core";

import type {
  FilterAction,
  FilterMatch,
  SpamAction,
} from "@/lib/moderation/spam/const";

import { FILTER_ACTIONS, FILTER_MATCH } from "@/lib/moderation/spam/const";

/**
 * AdminCP → Moderation → Word filter. Every enabled row is checked on each
 * public write (and, with `applyToProfiles`, on names and profile text).
 */
export const core_moderation_word_filters = camelCase.table.withRLS(
  "core_moderation_word_filters",
  t => ({
    id: t.serial().primaryKey(),
    /** Lowercased, normalized. `*` matches any letters: `spam*` hits "spammer". */
    pattern: t.varchar({ length: 200 }).notNull(),
    match: t
      .varchar({ enum: FILTER_MATCH, length: 16 })
      .$type<FilterMatch>()
      .notNull(),
    action: t
      .varchar({ enum: FILTER_ACTIONS, length: 16 })
      .$type<FilterAction>()
      .notNull(),
    /** For `replace`; `null` masks the match with `*`, one per character. */
    replacement: t.varchar({ length: 200 }),
    /** Also applied to names and profile text (block-only). */
    applyToProfiles: t.boolean().notNull().default(true),
    enabled: t.boolean().notNull().default(true),
    hits: t.integer().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    uniqueIndex("core_moderation_word_filters_pattern_idx").on(
      t.pattern,
      t.match,
    ),
  ],
);

/**
 * AdminCP → Moderation → Spam: the trust threshold and which checks run. One
 * row (`id = 1`); a missing row means the defaults.
 */
export const core_moderation_spam_settings = camelCase.table.withRLS(
  "core_moderation_spam_settings",
  t => ({
    id: t.integer().primaryKey().default(1),
    /** Published posts a member needs before they are trusted. */
    minApprovedPosts: t.integer().notNull().default(3),
    /** Hours since sign-up before a member is trusted. */
    minAccountAgeHours: t.integer().notNull().default(24),
    /** Ask the spam service about each sign-up. */
    checkSignUps: t.boolean().notNull().default(true),
    /** Ask the spam service about posts of members below the trust threshold. */
    checkContent: t.boolean().notNull().default(true),
    /** What a spam verdict does to a post. */
    onSpam: t
      .varchar({ length: 16 })
      .$type<SpamAction>()
      .notNull()
      .default("moderate"),
    /** The last time the service failed or timed out, and why (developer text). */
    lastErrorAt: t.timestamp(),
    lastError: t.varchar({ length: 500 }),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
);
