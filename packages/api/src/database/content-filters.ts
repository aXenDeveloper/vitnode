import { camelCase, uniqueIndex } from "drizzle-orm/pg-core";

import type { FilterAction, FilterMatch } from "@/lib/moderation/spam/const";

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
