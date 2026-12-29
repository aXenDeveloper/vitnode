import { infiniteQueryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

import type { SearchFeedPage } from "./types";

/** Default page size for search results and member timelines. */
export const SEARCH_FEED_PAGE_SIZE = 20;

// The unfiltered browse feed needs several days for the date rail.
const BROWSE_PAGE_SIZE = 60;

export type SearchFeedCursor = null | string;

/** The first page carries no cursor. Named, because a test has to say so too. */
export const SEARCH_FEED_FIRST_PAGE: SearchFeedCursor = null;

export interface SearchFeedParams {
  /** Partition member-specific feeds in the client cache. Never used as the session identity. */
  viewer?: string;
  scope?: "following" | "mine";
  authorId?: string;
  authorIds?: string;
  from?: string;
  search?: string;
  sort?: "newest" | "oldest" | "relevance";
  /** Tag slugs, comma separated; every one is required. */
  tags?: string;
  to?: string;
  types?: string;
}

export interface SearchFeedPageArgs {
  cursor: SearchFeedCursor;

  locale: string;
  params: SearchFeedParams;
}

export const SEARCH_QUERY_ROOT = ["search"] as const;

export const searchTimelineQuery = ({
  cursor,
  locale,
}: {
  cursor: SearchFeedCursor;
  locale: string;
}): Record<string, string> => ({
  first: String(SEARCH_FEED_PAGE_SIZE),
  lang: locale,
  previews: "true",
  ...(cursor === null ? {} : { cursor }),
});

export const searchFeedQuery = ({
  cursor,
  locale,
  params,
}: SearchFeedPageArgs): Record<string, string> => {
  const query: Record<string, string> = {
    first: String(SEARCH_FEED_PAGE_SIZE),
    lang: locale,
  };

  const { sort, ...filters } = params;
  if (
    params.viewer === undefined &&
    sort === "newest" &&
    !Object.values(filters).some(Boolean)
  ) {
    query.first = String(BROWSE_PAGE_SIZE);
  }
  // The single-author content browser renders a plain list, without previews.
  if (!params.authorId) query.previews = "true";
  if (params.scope) query.scope = params.scope;
  if (params.search) query.search = params.search;
  if (params.types) query.types = params.types;
  if (params.tags) query.tags = params.tags;
  if (params.authorId) query.authorId = params.authorId;
  if (params.authorIds) query.authorIds = params.authorIds;
  if (params.sort) query.sort = params.sort;
  if (params.from) query.from = params.from;
  if (params.to) query.to = params.to;
  if (cursor !== null) query.cursor = cursor;

  return query;
};

export const assertSearchFeedResponse = (
  response: Response,
  { cursor, locale }: SearchFeedPageArgs,
): void => {
  if (response.ok) return;

  throw new Error(
    `The search API answered ${response.status} for the feed (locale "${locale}", cursor ${cursor ?? "none"}).`,
  );
};

/**
 * Where the next page starts, or nothing after the last one. The newest-first
 * walk cursors by row id, so a `null` `endCursor` also ends the feed: sending
 * `cursor=null` would replay page one forever.
 */
export const nextSearchFeedCursor = (
  page: SearchFeedPage,
): SearchFeedCursor | undefined => {
  const { endCursor, hasNextPage } = page.pageInfo;

  if (!hasNextPage || endCursor === null) return undefined;

  return String(endCursor);
};

/**
 * The cache entry one feed reads and writes. The locale is in the key, because
 * `/discover` and `/pl/discover` are feeds over different documents.
 */
export const searchFeedQueryKey = ({
  locale,
  params,
}: {
  locale: string;
  params: SearchFeedParams;
}) => [...SEARCH_QUERY_ROOT, params, locale] as const;

/** Fetches one page; `signal` is optional, as an SSR read has none. */
export type SearchFeedPageFetcher = (
  args: SearchFeedPageArgs,
  options?: { signal?: AbortSignal },
) => Promise<SearchFeedPage>;

export const fetchSearchFeedPage: SearchFeedPageFetcher = async (
  args,
  { signal } = {},
) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: searchFeedQuery(args) },
    method: "get",
    module: "search",
    options: { signal },
    path: "/",
  });

  assertSearchFeedResponse(response, args);

  return await response.json();
};

/**
 * The one feed query a route loader warms and `SearchFeedContent` reads:
 *
 *     context.queryClient.infiniteQuery({
 *       ...searchFeedQueryOptions({...}),
 *       staleTime: "static",
 *     })
 *
 *     <SearchFeedContent queryOptions={searchFeedQueryOptions({...})} />
 *
 * `fetchPage` defaults to the universal fetcher. `initialData` is for a server
 * that has page one in hand and no cache to put it in; never pass it alongside
 * a hydrated Query cache, which already holds that page.
 */
export const searchFeedQueryOptions = ({
  fetchPage = fetchSearchFeedPage,
  initialData,
  locale,
  params,
}: {
  fetchPage?: SearchFeedPageFetcher;
  initialData?: SearchFeedPage;
  locale: string;
  params: SearchFeedParams;
}) =>
  infiniteQueryOptions({
    getNextPageParam: nextSearchFeedCursor,
    initialData: initialData
      ? { pageParams: [SEARCH_FEED_FIRST_PAGE], pages: [initialData] }
      : undefined,
    initialPageParam: SEARCH_FEED_FIRST_PAGE,
    // Reading `signal` makes the query cancellable, so a re-typed term leaves
    // one request in flight rather than one per keystroke.
    queryFn: async ({ pageParam, signal }) =>
      await fetchPage({ cursor: pageParam, locale, params }, { signal }),
    queryKey: searchFeedQueryKey({ locale, params }),
    staleTime: RECORD_STALE_TIME,
  });

export type SearchFeedQueryOptions = ReturnType<typeof searchFeedQueryOptions>;
