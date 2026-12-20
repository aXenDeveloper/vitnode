import type { Context } from "hono";

import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";

import type { ContentTagSummary } from "@/content/types";
import type { SearchDocument, SearchQueryParams } from "@/models/search";

import { contentIdKey } from "@/content/ids";
import { contentTagKey } from "@/content/tags/normalize";
import { readContentTags } from "@/content/tags/server/associations";
import { core_search_index } from "@/database/search";
import { core_tags } from "@/database/tags";

import { containsLikePattern } from "./api/like-pattern";
import { searchIndexFilters } from "./search-filters";

/** The content types whose records carry tags. */
const taggedTypes = (c: Context): Set<string> =>
  new Set(
    (c.get("core")?.contentTypes ?? []).flatMap(({ definition }) =>
      definition.tags?.enabled ? [definition.id] : [],
    ),
  );

/**
 * The current active tags of search hits, one query per content type, so a
 * page of results never fetches per hit. Hits of untagged types get `[]`.
 */
export const currentSearchHitTags = async (
  c: Context,
  hits: readonly { itemId: number | string; itemType: string }[],
): Promise<ContentTagSummary[][]> => {
  const tagged = taggedTypes(c);
  const byType = new Map<string, string[]>();
  for (const hit of hits) {
    if (!tagged.has(hit.itemType)) continue;
    const keys = byType.get(hit.itemType) ?? [];
    keys.push(contentIdKey(hit.itemId));
    byType.set(hit.itemType, keys);
  }
  const loaded = new Map<string, Map<string, ContentTagSummary[]>>();
  await Promise.all(
    [...byType].map(async ([itemType, keys]) => {
      loaded.set(itemType, await readContentTags(c.get("db"), itemType, keys));
    }),
  );

  return hits.map(
    hit => loaded.get(hit.itemType)?.get(contentIdKey(hit.itemId)) ?? [],
  );
};

/**
 * Stamps each document with its record's active tags - ids for the filter,
 * labels for text search - read from the tag table, one query per content
 * type. Whatever a builder passed is replaced: the tag table is the source of
 * truth, exactly as the content tables are for access scopes.
 */
export const withContentSearchTags = async (
  c: Context,
  docs: SearchDocument[],
): Promise<SearchDocument[]> => {
  const tagged = taggedTypes(c);
  const tags = await currentSearchHitTags(c, docs);

  return docs.map((doc, index) => {
    // A type without `tags` keeps its document exactly as built.
    if (!tagged.has(doc.itemType)) return doc;
    const docTags = tags[index] ?? [];

    return {
      ...doc,
      tagIds: docTags.map(tag => tag.id),
      tagLabels: docTags.map(tag => tag.label),
    };
  });
};

/** One tag a viewer may filter by, with how many records they can read carry it. */
export interface SearchTagSuggestion extends ContentTagSummary {
  count: number;
}

export const MAX_SEARCH_TAG_SUGGESTIONS = 10;

/**
 * Tags in use on records this viewer may read right now, with their count -
 * never a global or private count. The same visibility, access-scope and
 * language filters as a search: `params` must come from `SearchModel`, which
 * fills in the viewer's access. With `term`, only tags whose label contains
 * it, the ones that start with it first; without, the most used.
 *
 * Read from the canonical table, so it answers the same for every provider.
 */
export const searchTagSuggestions = async (
  c: Context,
  {
    limit,
    params,
    term,
  }: { limit: number; params: SearchQueryParams; term?: string },
): Promise<SearchTagSuggestion[]> => {
  const db = c.get("db");
  const key = term ? contentTagKey(term) : "";
  const used = db
    .select({
      itemId: core_search_index.itemId,
      itemType: core_search_index.itemType,
      tagId: sql<number>`unnest(${core_search_index.tagIds})`.as("tag_id"),
    })
    .from(core_search_index)
    .where(
      and(
        searchIndexFilters(c, { ...params, term: undefined }),
        sql`cardinality(${core_search_index.tagIds}) > 0`,
      ),
    )
    .as("used");
  const total = sql<number>`count(distinct (${used.itemType}, ${used.itemId}))::integer`;

  return await db
    .select({
      count: total,
      id: core_tags.id,
      label: core_tags.label,
      slug: core_tags.slug,
    })
    .from(used)
    .innerJoin(core_tags, eq(core_tags.id, used.tagId))
    .where(
      and(
        eq(core_tags.status, "active"),
        key === ""
          ? undefined
          : or(
              ilike(core_tags.key, containsLikePattern(key)),
              ilike(core_tags.slug, containsLikePattern(key)),
            ),
        params.tagIds?.length
          ? sql`${core_tags.id} <> ALL(${sql.param([...params.tagIds])}::integer[])`
          : undefined,
      ),
    )
    .groupBy(core_tags.id, core_tags.label, core_tags.slug)
    .orderBy(
      ...(key === "" ? [] : [desc(sql`starts_with(${core_tags.key}, ${key})`)]),
      desc(total),
      asc(core_tags.label),
    )
    .limit(Math.min(limit, MAX_SEARCH_TAG_SUGGESTIONS));
};
