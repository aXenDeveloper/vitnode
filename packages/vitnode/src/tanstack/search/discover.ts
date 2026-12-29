import type { SearchFeedParams } from "@/views/search/search-feed-query";

import { feedQueryKey, feedQueryOptions } from "./feed";

/** Discover is the browse feed: no term, newest first. */
export const DISCOVER_FEED_SORT = "newest" as const;

export const DISCOVER_FEED_PARAMS: SearchFeedParams = Object.freeze({
  sort: DISCOVER_FEED_SORT,
});

export const discoverFeedQueryKey = (locale: string, viewer = "") =>
  feedQueryKey({ locale, params: { ...DISCOVER_FEED_PARAMS, viewer } });

/** Warm the same viewer-specific page that the activity stream will read. */
export const discoverFeedQueryOptions = ({
  locale,
  viewer = "",
}: {
  locale: string;
  viewer?: string;
}) => feedQueryOptions({ locale, params: { ...DISCOVER_FEED_PARAMS, viewer } });
