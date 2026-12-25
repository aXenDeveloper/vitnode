import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";
import {
  camelCase,
  customType,
  index,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { core_files } from "./files";

// Drizzle ships no native `tsvector` type, so we declare it once and reuse it
// for the generated full-text-search column below. The column and its GIN index
// live in the schema (not a hand-written migration) so `drizzle-kit generate`
// and `push` stay the source of truth.
// https://orm.drizzle.team/docs/guides/postgresql-full-text-search
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

// Maps a VitNode language code to the Postgres text-search configuration used
// for stemming and stop-words. Besides the stable Snowball configs shipped by
// every Postgres, `pl` maps to `polish`, a hunspell dictionary VitNode's dev
// image installs (docker/postgres) - if you run your own Postgres without it,
// remove `pl` here or install the dictionary, otherwise the generated column
// fails to build. Codes that aren't mapped fall back to `simple` - tokenize +
// lowercase, no stemming.
export const SEARCH_TEXT_CONFIGS: Record<string, string> = {
  da: "danish",
  de: "german",
  en: "english",
  es: "spanish",
  fi: "finnish",
  fr: "french",
  hu: "hungarian",
  it: "italian",
  nl: "dutch",
  no: "norwegian",
  pl: "polish",
  pt: "portuguese",
  ro: "romanian",
  ru: "russian",
  sv: "swedish",
  tr: "turkish",
};

export const DEFAULT_SEARCH_TEXT_CONFIG = "simple";

// Resolves a language code (e.g. "en" or "en-US") to its Postgres config, used
// by the search adapter so `websearch_to_tsquery` matches the stored vector.
export const resolveSearchTextConfig = (languageCode?: null | string): string =>
  (languageCode &&
    // oxlint-disable-next-line typescript/prefer-nullish-coalescing
    SEARCH_TEXT_CONFIGS[languageCode.split("-")[0]?.toLowerCase() ?? ""]) ||
  DEFAULT_SEARCH_TEXT_CONFIG;

// SQL `CASE` that picks the text-search config per row from `languageCode`. The
// branches are constant `regconfig` literals, keeping the generated-column
// expression IMMUTABLE (a dynamic `column::regconfig` cast is rejected).
// Inlined, because a generated column's DDL cannot carry bind parameters.
const regconfig = (config: string): SQL => sql`${config}::regconfig`;
const SEARCH_CONFIG_CASE =
  sql`CASE lower(split_part(coalesce(nullif("core_search_index"."languageCode", ''), "core_search_index"."stemmingLocale"), '-', 1)) ${sql.join(
    Object.entries(SEARCH_TEXT_CONFIGS).map(
      ([code, config]) => sql`WHEN ${code} THEN ${regconfig(config)}`,
    ),
    sql` `,
  )} ELSE ${regconfig(DEFAULT_SEARCH_TEXT_CONFIG)} END`.inlineParams();

export const searchTitleVector = (title: AnyPgColumn): SQL =>
  sql`to_tsvector('simple'::regconfig, ${title})`;

// One row per (itemType, itemId, languageCode): multi-language content is
// indexed once per language so search and discovery can be scoped to the
// viewer's locale.
export const core_search_index = camelCase.table.withRLS(
  "core_search_index",
  t => ({
    id: t.serial().primaryKey(),
    pluginId: t.varchar({ length: 255 }).notNull(),
    itemType: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    languageCode: t.varchar({ length: 32 }).notNull().default(""),
    // Locale-neutral content stays visible in every language. Only the text
    // analyzer needs a locale. Existing rows start with the framework default.
    stemmingLocale: t.varchar({ length: 32 }).notNull().default("en"),
    authorIds: t
      .integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    title: t.text().notNull().default(""),
    content: t.text().notNull().default(""),
    // Stable ids of the item's active topic tags (`core_tags`). A tag filter
    // requires every selected id: `tagIds @> ARRAY[...]`, answered by the GIN
    // index below. Empty for untagged items and content without `tags`.
    tagIds: t
      .integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    // The same tags' labels, space separated, so an ordinary text search
    // also finds an item by its tags.
    tagLabels: t.text().notNull().default(""),
    // Generated tsvector for full-text search. The text-search config is chosen
    // per row from `languageCode` (see `SEARCH_CONFIG_CASE`); title is weighted
    // above body. Referenced via raw `sql` in the Postgres search adapter.
    searchVector: tsvector("search_vector")
      .notNull()
      .generatedAlwaysAs(
        (): SQL =>
          sql`setweight(to_tsvector(${SEARCH_CONFIG_CASE}, coalesce(${core_search_index.title}, '')), 'A') || setweight(to_tsvector(${SEARCH_CONFIG_CASE}, coalesce(${core_search_index.tagLabels}, '')), 'B') || setweight(to_tsvector(${SEARCH_CONFIG_CASE}, coalesce(${core_search_index.content}, '')), 'B')`,
      ),
    containerType: t.varchar({ length: 100 }),
    containerId: t.integer(),
    // The access scopes the item was filed in when it was indexed, as
    // `family:scopeId` (`forum.forums:12`, `blog.category:3`). A query keeps a
    // row only when every scope is one the viewer may read; the content
    // tables are still checked before a result is returned, so a stale row
    // never grants anything.
    accessScopes: t
      .text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    url: t.text(),
    isPublic: t.boolean().notNull().default(true),
    isHidden: t.boolean().notNull().default(false),
    imageId: t
      .integer()
      .references(() => core_files.id, { onDelete: "set null" }),
    metadata: t.jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t.timestamp(),
    indexedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    unique("core_search_index_item_unique").on(
      t.itemType,
      t.itemId,
      t.languageCode,
    ),
    index("core_search_index_search_vector_idx").using("gin", t.searchVector),
    index("core_search_index_title_vector_idx").using(
      "gin",
      searchTitleVector(t.title),
    ),
    index("core_search_index_created_at_idx").on(t.createdAt),
    index("core_search_index_author_ids_idx").using("gin", t.authorIds),
    index("core_search_index_tag_ids_idx").using("gin", t.tagIds),
    index("core_search_index_item_type_idx").on(t.itemType),
    index("core_search_index_language_code_idx").on(t.languageCode),
    index("core_search_index_is_public_idx").on(t.isPublic),
    index("core_search_index_image_id_idx").on(t.imageId),
    index("core_search_index_container_idx").on(t.containerType, t.containerId),
    index("core_search_index_access_scopes_idx").using("gin", t.accessScopes),
  ],
);

export const core_search_popularity = camelCase.table.withRLS(
  "core_search_popularity",
  t => ({
    itemType: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    logScore: t.doublePrecision().notNull(),
    views: t.integer().notNull().default(0),
    clicks: t.integer().notNull().default(0),
    comments: t.integer().notNull().default(0),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.itemType, t.itemId] }),
    index("core_search_popularity_log_score_idx").on(t.logScore),
  ],
);
