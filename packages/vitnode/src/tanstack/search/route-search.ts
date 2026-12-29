import type { SearchFeedParams } from "@/views/search/search-feed-query";

import {
  normalizeSearchTags,
  normalizeSearchTerm,
  searchFeedParamsFor,
} from "@/views/search/search-params";

export interface SearchRouteSearch {
  search?: string;
  /** Tag slugs, comma separated: `?tags=postgresql,performance`. */
  tags?: string;
}

export const normalizeSearchRouteSearch = (
  input: Record<string, unknown>,
): SearchRouteSearch => {
  const search = normalizeSearchTerm(input.search);
  const tags = normalizeSearchTags(input.tags);

  return {
    ...(search === undefined ? {} : { search }),
    ...(tags.length === 0 ? {} : { tags: tags.join(",") }),
  };
};

/**
 * The tags a page answered for, when they differ from the ones the URL named
 * - an old slug kept as an alias, or a merged tag - as the `?tags=` value to
 * redirect to. `undefined` when the URL already holds the current slugs, or
 * when a tag is missing (the page explains that instead).
 */
export const canonicalSearchTags = (
  page:
    | undefined
    | { missingTags?: readonly string[]; tags?: readonly { slug: string }[] },
  requested: string | undefined,
): string | undefined => {
  if (!page?.tags || !requested || (page.missingTags?.length ?? 0) > 0) {
    return undefined;
  }
  const canonical = page.tags.map(tag => tag.slug).join(",");

  return canonical === requested ? undefined : canonical;
};

export const searchRouteFeedParams = ({
  search,
  tags,
}: SearchRouteSearch): SearchFeedParams =>
  searchFeedParamsFor({ search, tags: normalizeSearchTags(tags) });
