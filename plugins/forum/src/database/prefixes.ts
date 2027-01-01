import type { MultiLangValue } from "@vitnode/api/lib/helpers/lang-value";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { camelCase, index } from "drizzle-orm/pg-core";

import { PREFIX_SLUG_MAX } from "@/content/prefix";

/**
 * The topic prefixes staff set up in AdminCP → Forum → Prefixes, shared by all
 * forums. Which forums offer one, and in what order, is each forum's own
 * setting. A merged prefix keeps its row with `mergedIntoId`, so an id stored
 * somewhere else - a waiting edit, a revision - still finds the one it became.
 */
export const forum_prefixes = camelCase.table.withRLS(
  "forum_prefixes",
  t => ({
    id: t.serial().primaryKey(),
    /** One entry per language, the site's default one first. */
    name: t.jsonb().$type<MultiLangValue>().notNull(),
    slug: t.varchar({ length: PREFIX_SLUG_MAX }).notNull().unique(),
    icon: t.varchar({ length: 64 }),
    /** The id of a color preset; `null` for the neutral badge. */
    color: t.varchar({ length: 32 }),
    /**
     * Roles whose members may choose it; `null` is everyone. A deleted role's
     * id stays and matches nobody, so a restriction never opens up by itself.
     */
    roleIds: t.integer().array(),
    status: t
      .varchar({ enum: ["active", "merged"], length: 16 })
      .notNull()
      .default("active"),
    mergedIntoId: t.integer().references((): AnyPgColumn => forum_prefixes.id, {
      onDelete: "set null",
    }),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [index("forum_prefixes_merged_into_idx").on(t.mergedIntoId)],
);

/** Slugs a prefix had before a rename or a merge, for links shared with them. */
export const forum_prefix_aliases = camelCase.table.withRLS(
  "forum_prefix_aliases",
  t => ({
    slug: t.varchar({ length: PREFIX_SLUG_MAX }).primaryKey(),
    prefixId: t
      .integer()
      .notNull()
      .references(() => forum_prefixes.id, { onDelete: "cascade" }),
  }),
  t => [index("forum_prefix_aliases_prefix_idx").on(t.prefixId)],
);
