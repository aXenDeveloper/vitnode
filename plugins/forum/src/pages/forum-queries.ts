import type { QueryClient } from "@tanstack/react-query";

import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import {
  OPERATIONAL_STALE_TIME,
  RECORD_STALE_TIME,
} from "@vitnode/core/lib/query-freshness";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { z } from "zod";

import {
  FORUM_FEED_DEFAULT_SOLUTION_FILTER,
  FORUM_FEED_DEFAULT_SORT,
  FORUM_FEED_DEFAULT_TOP_WINDOW,
  isWindowedForumFeedSort,
} from "@/feed-sorts";
import { manifest } from "@/manifest.gen";

import type { ForumSearch } from "./forum-links";

import { fetchForums, fetchForumStats, zodFeedTopic } from "./forum-data";
import { prefixKeys } from "./prefix-queries";

const FORUM_TREE_STALE_TIME = RECORD_STALE_TIME;

export const TOPIC_STALE_TIME = RECORD_STALE_TIME;

export const FORUM_ACTIVITY_STALE_TIME = OPERATIONAL_STALE_TIME;

export const PENDING_STALE_TIME = OPERATIONAL_STALE_TIME;

const all = [manifest.id] as const;
const reads = [...all, "reads"] as const;
const commentLinks = [...all, "comment-link"] as const;
const submissions = [...all, "pending"] as const;
const topicDetails = [...all, "topic"] as const;
const topicLists = [...all, "topic-list"] as const;

export const forumQueryKeys = {
  all,
  commentLink: (slug: string) => [...commentLinks, slug] as const,
  commentLinks: () => commentLinks,
  forum: (idOrSlug: string, locale: string) =>
    [...all, "forum", locale, idOrSlug] as const,
  forums: (locale: string) => [...all, "forums", locale] as const,
  forumStats: () => [...all, "forum-stats"] as const,
  reads: () => reads,
  topicReads: (userId: number, ids: readonly number[]) =>
    [...reads, userId, ids] as const,
  /** Not under `reads`: marking topics read must not move it mid-visit. */
  topicLastRead: (userId: number, topicId: number) =>
    [...all, "last-read", userId, topicId] as const,
  pending: (userId: number, page: number) =>
    [...submissions, userId, { page }] as const,
  submissions: () => submissions,
  thread: (topicId: number) => [...all, "thread", topicId] as const,
  topic: (slug: string) => [...topicDetails, slug] as const,
  topicDetails: () => topicDetails,
  topicPinned: (topicId: number) =>
    [...topicDetails, "pinned", topicId] as const,
  topicPinStates: () => [...all, "pin"] as const,
  /** A topic's public solution; under `topicDetails`, so topic writes expire it. */
  topicSolution: (topicId: number) =>
    [...topicDetails, "solution", topicId] as const,
  topicSolutionControls: (userId: number, topicId: number) =>
    [...all, "solution-controls", userId, topicId] as const,
  topicSolutionControlStates: () => [...all, "solution-controls"] as const,
  /** The staff among a topic's reply authors; the same for every reader. */
  topicStaff: (topicId: number, authorIds: readonly number[]) =>
    [...all, "topic-staff", topicId, authorIds] as const,
  topicPin: (userId: number, topicId: number) =>
    [...all, "pin", userId, topicId] as const,
  topicFeed: (request: FeedRequest) =>
    [...topicLists, "feed", request] as const,
  topicFeeds: () => [...topicLists, "feed"] as const,
  topicLists: () => topicLists,
};

export const isSharedResponse = (res: Response): boolean =>
  !/\b(?:no-store|private)\b/i.test(res.headers.get("cache-control") ?? "");

/** A feed: every readable forum, or `forumId` and its direct children. `page` is not used. */
export type FeedRequest = ForumSearch & { forumId?: number };

// Individual topics share this module. Only feed responses need these schemas.
let feedTopics: undefined | z.ZodArray<typeof zodFeedTopic>;
const createLiveTopics = () =>
  z.array(
    zodFeedTopic.pick({
      commentCount: true,
      id: true,
      lastActivityAt: true,
      replies: true,
      solved: true,
    }),
  );
let liveTopics: ReturnType<typeof createLiveTopics> | undefined;

/** One page of a feed, read now. */
export const fetchFeedPage = async (
  request: FeedRequest & {
    /** Topics per page, at most 25, which is the default. */
    limit?: number;
  },
  page: number,
  latestOnly = false,
) => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "forum",
    path: "/feed",
    args: {
      query: {
        ...(request.forumId === undefined
          ? {}
          : { forumId: request.forumId, children: "1" as const }),
        ...(latestOnly ? { latestOnly: "1" as const } : {}),
        ...(request.limit === undefined ? {} : { limit: request.limit }),
        page,
        prefix: request.prefix,
        solution: request.solution ?? FORUM_FEED_DEFAULT_SOLUTION_FILTER,
        sort: request.sort ?? FORUM_FEED_DEFAULT_SORT,
        t: request.t ?? FORUM_FEED_DEFAULT_TOP_WINDOW,
      },
    },
  });

  if (res.status !== 200) throw new Error("Loading the topics failed.");

  const { items, pageInfo, latestIds, solutions } = await res.json();

  feedTopics ??= z.array(zodFeedTopic);
  return {
    pageInfo,
    latestIds,
    /** Whether the Solved and Unsolved filters apply to this feed. */
    solutions,
    topics: feedTopics.parse(items),
  };
};

/**
 * A topic feed that grows as the reader scrolls, a page of 25 at a time.
 * Loaders warm it with `queryClient.infiniteQuery`; it travels with the HTML,
 * so pages read it with `useSuspenseInfiniteQuery`.
 */
export const feedInfiniteQueryOptions = (request: FeedRequest) => {
  const key: FeedRequest = {
    ...(request.forumId === undefined ? {} : { forumId: request.forumId }),
    sort: request.sort ?? FORUM_FEED_DEFAULT_SORT,
    ...(isWindowedForumFeedSort(request.sort)
      ? { t: request.t ?? FORUM_FEED_DEFAULT_TOP_WINDOW }
      : {}),
    // Part of the key, like the sort: each subset is its own feed.
    ...(request.prefix ? { prefix: request.prefix } : {}),
    ...(request.solution ? { solution: request.solution } : {}),
  };

  return infiniteQueryOptions({
    getNextPageParam: (last: FeedPage) =>
      last.pageInfo.hasNextPage ? last.pageInfo.page + 1 : undefined,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => await fetchFeedPage(key, pageParam),
    queryKey: forumQueryKeys.topicFeed(key),
    staleTime: FORUM_ACTIVITY_STALE_TIME,
  });
};

export type FeedPage = Awaited<ReturnType<typeof fetchFeedPage>>;

/**
 * The live parts of feed cards - comment count, last activity, reply preview
 * - for the given topics (at most 100), read now with the viewer's access.
 */
export const fetchFeedLive = async (ids: readonly number[]) => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "forum",
    path: "/feed/live",
    args: { query: { ids: ids.join(",") } },
  });
  if (res.status !== 200) throw new Error("Loading live topic data failed.");
  const { items } = await res.json();

  liveTopics ??= createLiveTopics();
  return liveTopics.parse(items);
};

/**
 * The signed-in member's read state for one page of topics: topic id → how
 * many public comments they had read. Unread topics are absent. Private, so it
 * is fetched in the browser only.
 */
export const topicReadsQueryOptions = (
  userId: number,
  ids: readonly number[],
) =>
  queryOptions({
    enabled: ids.length > 0,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/reads",
        args: { query: { ids: ids.join(",") } },
      });
      if (res.status !== 200) throw new Error("Loading read state failed.");
      const { items } = await res.json();

      return new Map(items.map(item => [item.id, item.readCount]));
    },
    queryKey: forumQueryKeys.topicReads(userId, ids),
    staleTime: OPERATIONAL_STALE_TIME,
  });

/**
 * When the signed-in member last read one topic, as it was when they arrived:
 * the page marks the topic read right after, so the loader reads it fresh on
 * every visit and the page keeps it until the next one. `null` when never
 * read. Private: never warmed for a shared render.
 */
export const topicLastReadQueryOptions = (
  userId: number,
  topicId: number,
  read = fetcher,
) =>
  queryOptions({
    queryFn: async () => {
      const res = await read({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/read",
        args: { params: { id: topicId } },
      });
      if (res.status !== 200) throw new Error("Loading the read state failed.");

      return (await res.json()).readAt;
    },
    queryKey: forumQueryKeys.topicLastRead(userId, topicId),
    staleTime: "static",
  });

/**
 * Whether a topic is pinned and whether the signed-in member may pin it.
 * Private, so it is fetched in the browser only, and only for moderators.
 */
export const topicPinQueryOptions = (userId: number, topicId: number) =>
  queryOptions({
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/pin",
        args: { params: { id: topicId } },
      });
      if (res.status === 404) return { canPin: false, pinned: false };
      if (res.status !== 200) throw new Error("Loading the pin state failed.");

      return await res.json();
    },
    queryKey: forumQueryKeys.topicPin(userId, topicId),
    staleTime: OPERATIONAL_STALE_TIME,
  });

/**
 * Whether a topic is pinned, the same for every reader, so the page's loader
 * can warm it and the title shows its pin on the first paint.
 */
export const topicPinnedQueryOptions = (topicId: number, read = fetcher) =>
  queryOptions({
    queryFn: async () => {
      const res = await read({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/pin",
        args: { params: { id: topicId } },
      });
      if (res.status === 404) return false;
      if (res.status !== 200) throw new Error("Loading the pin state failed.");

      return (await res.json()).pinned;
    },
    queryKey: forumQueryKeys.topicPinned(topicId),
    staleTime: TOPIC_STALE_TIME,
  });

/** Pins a topic to the top of its forum, or unpins it, as a moderator. */
export const saveTopicPin = async (
  topicId: number,
  pinned: boolean,
): Promise<void> => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "put",
    module: "forum",
    path: "/topics/{id}/pin",
    args: { body: { pinned }, params: { id: topicId } },
  });
  if (res.status !== 200) throw new Error("Saving the pin state failed.");
};

/** Marks topics read for the signed-in member, up to their comments now. */
export const markTopicsRead = async (ids: number[]) => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "post",
    module: "forum",
    path: "/reads",
    args: { body: { ids } },
  });
  if (res.status !== 200) throw new Error("Marking topics read failed.");
  return (await res.json()).items;
};

/** Marks everything published until now read for the signed-in member. */
export const markAllTopicsRead = async (): Promise<void> => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "post",
    module: "forum",
    path: "/reads/all",
  });
  if (res.status !== 200) throw new Error("Marking everything read failed.");
};

/** Expires the signed-in member's read state, so feeds ask again. */
export const invalidateTopicReads = async (
  queryClient: QueryClient,
): Promise<void> => {
  await queryClient.invalidateQueries({ queryKey: forumQueryKeys.reads() });
};

export const forumsQueryOptions = (locale: string) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => await fetchForums(locale),
    queryKey: forumQueryKeys.forums(locale),
    staleTime: FORUM_TREE_STALE_TIME,
  });

/**
 * The forums read again now, after the server refused one the page still
 * offered. Expires every forum's own page too.
 */
export const refetchForums = async (
  queryClient: QueryClient,
  locale: string,
) => {
  await queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      queryKey[0] === manifest.id &&
      (queryKey[1] === "forum" || queryKey[1] === "forums"),
  });

  return await queryClient.query(forumsQueryOptions(locale));
};

export const forumStatsQueryOptions = (read = fetcher) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => await fetchForumStats(read),
    queryKey: forumQueryKeys.forumStats(),
    staleTime: FORUM_ACTIVITY_STALE_TIME,
  });

export const forumQueryOptions = (
  idOrSlug: string,
  locale: string,
  read = fetcher,
) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await read({
        plugin: manifest.id,
        method: "get",
        module: "content/forums",
        path: "/{idOrSlug}",
        args: {
          params: { idOrSlug: encodeURIComponent(idOrSlug) },
          query: { locale },
        },
      });

      if (res.status === 404) return null;
      if (res.status !== 200) throw new Error("Loading the forum failed.");

      return await res.json();
    },
    queryKey: forumQueryKeys.forum(idOrSlug, locale),
    staleTime: ({ state }) => (state.data ? FORUM_TREE_STALE_TIME : 0),
  });

/**
 * The forum by id or slug, seeded under its other key as well.
 *
 * The forum page asks by slug and the topic page by id, so without this the
 * same response is fetched twice when a reader moves between them. A slug made
 * only of digits is left alone: the route reads it as an id, so caching the
 * forum under it would answer for a different forum.
 */
export const queryForum = async (
  queryClient: QueryClient,
  idOrSlug: string,
  locale: string,
  read = fetcher,
) => {
  const data = await queryClient.query(
    forumQueryOptions(idOrSlug, locale, read),
  );
  if (!data) return data;

  const { id, slug } = data.container;
  // Through `query` with the data already in hand, so the copy is built from
  // the same options - `meta` included, which keeps it out of the SSR payload.
  // A fresh entry is left as it is; a stale one takes this newer copy.
  await Promise.all(
    [String(id), slug]
      .filter(key => key !== idOrSlug && !(key === slug && /^\d+$/.test(slug)))
      .map(
        async key =>
          await queryClient.query({
            ...forumQueryOptions(key, locale),
            queryFn: () => data,
          }),
      ),
  );

  return data;
};

/** Expires what a comment write changes outside its thread: counts, lists, pending posts. */
export const invalidateForumCounts = async (
  queryClient: QueryClient,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.submissions() }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.topicLists() }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.forumStats() }),
  ]);
};

export const invalidateForumComments = async (
  queryClient: QueryClient,
  topicId: number,
): Promise<void> => {
  await Promise.all([
    invalidateForumCounts(queryClient),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.thread(topicId) }),
  ]);
};

/**
 * Expires the timeline between every topic's replies, after a close, move,
 * pin, edit or answer change wrote a new entry.
 */
export const invalidateTopicActivity = async (
  queryClient: QueryClient,
): Promise<void> => {
  await queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      queryKey[0] === manifest.id &&
      queryKey[1] === "thread" &&
      queryKey.at(-1) === "activity",
  });
};

export const invalidateForumTopics = async (
  queryClient: QueryClient,
): Promise<void> => {
  await Promise.all([
    invalidateTopicActivity(queryClient),
    queryClient.invalidateQueries({
      queryKey: forumQueryKeys.topicPinStates(),
    }),
    // Closing or moving a topic changes who may mark its answer.
    queryClient.invalidateQueries({
      queryKey: forumQueryKeys.topicSolutionControlStates(),
    }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.commentLinks() }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.submissions() }),
    queryClient.invalidateQueries({
      queryKey: forumQueryKeys.topicDetails(),
    }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.topicLists() }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.forumStats() }),
    queryClient.invalidateQueries({ queryKey: prefixKeys.all() }),
  ]);
};

/** Closes the topic to new comments, or reopens it; resolves to `close`. */
export const saveTopicClosed = async (topicId: number, close: boolean) => {
  const res = close
    ? await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/topics",
        path: "/{id}/close",
        args: { params: { id: topicId } },
      })
    : await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/topics",
        path: "/{id}/reopen",
        args: { params: { id: topicId } },
      });
  if (res.status !== 200) throw new Error(String(res.status));

  return close;
};

/** Hides the topic from readers, with an optional reason, or shows it again. */
export const saveTopicHidden = async (
  topicId: number,
  hide: false | { reason: null | string },
) => {
  const res = hide
    ? await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/topics",
        path: "/{id}/hide",
        args: {
          params: { id: topicId },
          body: hide.reason === null ? {} : { reason: hide.reason },
        },
      })
    : await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/topics",
        path: "/{id}/unhide",
        args: { params: { id: topicId } },
      });
  if (res.status !== 200) throw new Error(String(res.status));

  return hide !== false;
};

/** Deletes the topic with its replies. */
export const deleteTopic = async (topicId: number) => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "post",
    module: "content/topics",
    path: "/{id}/delete",
    args: { params: { id: topicId } },
  });
  if (res.status !== 200) throw new Error(String(res.status));
};

/** Move one topic through the Content Engine, which also checks the destination. */
export const moveTopic = async (
  topicId: number,
  to: number,
  /** Leave out to keep the prefix where the new forum offers it too. */
  prefix?: number,
) => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "post",
    module: "content/topics",
    path: "/{id}/move",
    args: {
      params: { id: topicId },
      body: { to, ...(prefix === undefined ? {} : { values: { prefix } }) },
    },
  });
  return {
    status: res.status,
    changed: res.status === 200 && (await res.json()).changed,
  };
};
