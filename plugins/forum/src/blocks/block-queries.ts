import { queryOptions } from "@tanstack/react-query";

import type { ForumFeedSort } from "@/feed-sorts";

import { FORUM_FEED_PAGE_SIZE } from "@/feed-sorts";
import {
  fetchForums,
  fetchForumStats,
  forumTreeStats,
} from "@/pages/forum-data";
import {
  fetchFeedPage,
  FORUM_ACTIVITY_STALE_TIME,
  forumQueryKeys,
  TOPIC_STALE_TIME,
} from "@/pages/forum-queries";

/*
 * The blocks' own entries beside the forum pages' ones: a page's loader sends
 * its data itself and keeps its queries out of the HTML, while a block's data
 * only reaches the browser with its query. Each key extends the page's, so a
 * new topic or forum expires both.
 */

/** A whole number of topics the feed can answer with. */
export const blockLimit = (limit: number): number =>
  Math.min(Math.max(Math.trunc(limit) || 1, 1), FORUM_FEED_PAGE_SIZE);

/** The first topics of the whole forum, with only what a row shows. */
export const blockTopicsQueryOptions = ({
  limit,
  sort,
}: {
  limit: number;
  sort: ForumFeedSort;
}) =>
  queryOptions({
    queryFn: async () => {
      const { topics } = await fetchFeedPage({ limit, sort }, 1);

      return topics.map(
        ({
          author,
          authorAttribution,
          closed,
          commentCount,
          forum,
          id,
          lastActivityAt,
          publishedAt,
          slug,
          solved,
          title,
        }) => ({
          author,
          authorAttribution,
          closed,
          commentCount,
          forum,
          id,
          lastActivityAt,
          publishedAt,
          slug,
          solved,
          title,
        }),
      );
    },
    queryKey: [...forumQueryKeys.topicLists(), "block", { limit, sort }],
    staleTime: FORUM_ACTIVITY_STALE_TIME,
  });

export type BlockTopic = Awaited<
  ReturnType<NonNullable<ReturnType<typeof blockTopicsQueryOptions>["queryFn"]>>
>[number];

/** Every forum the visitor may see, in tree order. */
export const blockForumsQueryOptions = (locale: string) =>
  queryOptions({
    queryFn: async () => await fetchForums(locale),
    queryKey: [...forumQueryKeys.forums(locale), "block"],
    staleTime: TOPIC_STALE_TIME,
  });

/** Each forum's counts and newest post, or `null`: a failed read costs only them. */
export const blockForumStatsQueryOptions = () =>
  queryOptions({
    queryFn: async () => {
      const stats = await fetchForumStats().catch(() => null);

      return stats?.map(forumTreeStats) ?? null;
    },
    queryKey: [...forumQueryKeys.forumStats(), "block"],
    staleTime: FORUM_ACTIVITY_STALE_TIME,
  });
