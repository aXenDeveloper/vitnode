import type { Context } from "hono";

import type { ContentTagSummary } from "@/content/types";
import type { SearchResult } from "@/models/search";

import { parseContentTagSlugs } from "@/content/tags/normalize";
import { resolveContentTagSlugs } from "@/content/tags/server/vocabulary";

export interface SearchTagFilter {
  /**
   * Requested slugs that name no usable tag - malformed, unknown, archived, or
   * over the limit. When any is present the search answers no results rather
   * than dropping the tag and broadening it.
   */
  missingTags: string[];
  /** Stable ids to require, or `undefined` when no tag was asked for. */
  tagIds: number[] | undefined;
  /** The resolved tags, with their current slugs, in request order. */
  tags: ContentTagSummary[];
}

/**
 * Turns a shared `?tags=postgresql,performance` value into stable tag ids:
 * current slugs, old slugs kept as aliases, and merged tags (followed to the
 * tag they were merged into) all resolve.
 */
export const resolveSearchTagFilter = async (
  c: Context,
  value: string | undefined,
): Promise<SearchTagFilter> => {
  const { invalid, slugs } = parseContentTagSlugs(value);
  if (slugs.length === 0 && invalid.length === 0) {
    return { missingTags: [], tagIds: undefined, tags: [] };
  }

  const { missing, tags } = await resolveContentTagSlugs(c.get("db"), slugs);

  return {
    missingTags: [...invalid, ...missing],
    tagIds: tags.map(tag => tag.id),
    tags,
  };
};

/** The empty answer to a tag filter that cannot be satisfied. */
export const emptySearchResult = (): SearchResult => ({
  edges: [],
  pageInfo: {
    count: 0,
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    totalCount: 0,
  },
});
