import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";
import { camelCase, index, primaryKey, uniqueIndex } from "drizzle-orm/pg-core";

import type { ContentTagStatus } from "../content/tags/normalize";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { CONTENT_TAG_STATUSES } from "../content/tags/normalize";
import { core_users } from "./users";

/**
 * The curated topic tag vocabulary, shared by every content type that opts
 * into `tags`. Independent of cache tags and translation keys.
 *
 * `key` is the normalized identity (`contentTagKey`), so two spellings of one
 * label are one row; `slug` is the canonical URL. A merged tag keeps its row
 * with `status: "merged"` and `mergedIntoId`, so its old links still resolve.
 * A member's suggestion is a `pending` row with `createdBy` set, until staff
 * approve or reject it.
 */
export const core_tags = camelCase.table.withRLS(
  "core_tags",
  t => ({
    id: t.serial().primaryKey(),
    label: t.varchar({ length: 80 }).notNull(),
    key: t.varchar({ length: 160 }).notNull(),
    slug: t.varchar({ length: 80 }).notNull(),
    status: t
      .varchar({ enum: CONTENT_TAG_STATUSES, length: 16 })
      .$type<ContentTagStatus>()
      .notNull()
      .default("active"),
    mergedIntoId: t
      .integer()
      .references((): AnyPgColumn => core_tags.id, { onDelete: "set null" }),
    /** Listed first in the author's picker. */
    recommended: t.boolean().notNull().default(false),
    /**
     * Roles whose members may add the tag; `null` is everyone. Everyone still
     * sees it and browses by it. A deleted role's id stays and matches nobody,
     * so a restriction never opens up by itself.
     */
    roleIds: t.integer().array(),
    createdBy: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    uniqueIndex("core_tags_key_unique").on(t.key),
    uniqueIndex("core_tags_slug_unique").on(t.slug),
    index("core_tags_status_idx").on(t.status, t.label),
    index("core_tags_created_by_pending_idx")
      .on(t.createdBy)
      .where(sql`"status" = 'pending'`),
    index("core_tags_merged_into_idx")
      .on(t.mergedIntoId)
      .where(sql`"mergedIntoId" IS NOT NULL`),
  ],
);

/**
 * Old slugs of a tag: written on rename, so a shared `?tags=` link keeps
 * working and is answered with the current slug. Unique across the
 * vocabulary together with `core_tags.slug`, which the service enforces.
 */
export const core_tag_aliases = camelCase.table.withRLS(
  "core_tag_aliases",
  t => ({
    slug: t.varchar({ length: 80 }).primaryKey(),
    tagId: t
      .integer()
      .references(() => core_tags.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("core_tag_aliases_tag_idx").on(t.tagId)],
);

/**
 * The tags of one Content Engine record. `itemId` is the canonical id key
 * (`contentIdKey`), like follows and views, so every id strategy fits. One row
 * per record and tag; `position` keeps the author's order.
 *
 * The primary key answers "the tags of these records"; the tag index answers
 * "the records with this tag" for merges, renames and usage counts.
 */
export const core_content_tags = camelCase.table.withRLS(
  "core_content_tags",
  t => ({
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    tagId: t
      .integer()
      .references(() => core_tags.id, { onDelete: "cascade" })
      .notNull(),
    position: t.smallint().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.contentTypeId, t.itemId, t.tagId] }),
    index("core_content_tags_tag_idx").on(t.tagId, t.contentTypeId, t.itemId),
  ],
);
