import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

import type { SearchFeedParams } from "./search-feed-query";

import { SEARCH_QUERY_ROOT } from "./search-feed-query";

const facetsQuery = ({
  locale,
  params,
}: {
  locale: string;
  params: SearchFeedParams;
}): Record<string, string> => {
  const query: Record<string, string> = { lang: locale };

  if (params.search) query.search = params.search;
  if (params.authorIds) query.authorIds = params.authorIds;
  if (params.from) query.from = params.from;
  if (params.to) query.to = params.to;
  if (params.tags) query.tags = params.tags;

  return query;
};

/**
 * Tags in use on readable results, with counts: with selected `tags`, only the
 * ones that also appear beside all of them; with `term`, only labels that
 * contain it. Keyed by both, never by viewer: the counts come from what this
 * viewer may read, and the cache is the viewer's own.
 */
export const searchTagFacetsQueryOptions = ({
  locale,
  tags,
  term,
}: {
  locale: string;
  tags: readonly string[];
  term: string;
}) => {
  const query: Record<string, string> = { lang: locale };
  if (tags.length > 0) query.tags = tags.join(",");
  if (term) query.search = term;

  return queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query },
        method: "get",
        module: "search",
        options: { signal },
        path: "/tags",
      });

      if (!response.ok) {
        throw new Error(
          `The search API answered ${response.status} for the tag filter.`,
        );
      }

      return await response.json();
    },
    queryKey: [...SEARCH_QUERY_ROOT, "tags", query] as const,
    staleTime: RECORD_STALE_TIME,
  });
};

export const searchFacetsQueryOptions = ({
  locale,
  params,
  profile = false,
}: {
  locale: string;
  params: SearchFeedParams;
  /** Return profile counters alongside unfiltered browse totals. */
  profile?: boolean;
}) => {
  const query = facetsQuery({ locale, params });
  if (profile) query.profile = "1";

  return queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query },
        method: "get",
        module: "search",
        options: { signal },
        path: "/facets",
      });

      if (!response.ok) {
        throw new Error(
          `The search API answered ${response.status} for the type counts.`,
        );
      }

      return await response.json();
    },
    queryKey: [...SEARCH_QUERY_ROOT, "facets", query] as const,
    staleTime: RECORD_STALE_TIME,
  });
};

export const searchAuthorsQueryOptions = ({ term }: { term: string }) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: term ? { search: term } : {} },
        method: "get",
        module: "search",
        options: { signal },
        path: "/authors",
      });

      if (!response.ok) {
        throw new Error(
          `The search API answered ${response.status} for the author lookup.`,
        );
      }

      return await response.json();
    },
    queryKey: [...SEARCH_QUERY_ROOT, "authors", term] as const,
    staleTime: RECORD_STALE_TIME,
  });
