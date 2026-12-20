import type { QueryClient } from "@tanstack/react-query";

import { InfiniteQueryObserver, queryOptions } from "@tanstack/react-query";
import { OPERATIONAL_STALE_TIME } from "@vitnode/core/lib/query-freshness";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { manifest } from "@/manifest.gen";

import type { topicCommentsQueryOptions } from "./topic-comments";

import {
  forumQueryKeys,
  invalidateTopicActivity,
  isSharedResponse,
  TOPIC_STALE_TIME,
} from "./forum-queries";

/**
 * A topic's solution as every reader sees it: whether its forum takes
 * solutions, and the marked reply's excerpt, author and slug. Shared, so the
 * topic page's loader warms it and the summary renders on the server.
 */
export const topicSolutionQueryOptions = (topicId: number, read = fetcher) =>
  queryOptions({
    queryFn: async () => {
      const res = await read({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/solution",
        args: { params: { id: topicId } },
      });
      if (res.status === 404) {
        return { enabled: false, shared: false, solution: null };
      }
      if (res.status !== 200) throw new Error("Loading the solution failed.");

      return { ...(await res.json()), shared: isSharedResponse(res) };
    },
    queryKey: forumQueryKeys.topicSolution(topicId),
    staleTime: ({ state }) => (state.data?.shared ? TOPIC_STALE_TIME : 0),
  });

export type TopicSolutionState = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof topicSolutionQueryOptions>["queryFn"]>
  >
>;

/**
 * What the signed-in member may do with a topic's solution, and the version
 * to send back. Private: never in shared HTML.
 */
export const topicSolutionControlsQueryOptions = (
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
        path: "/topics/{id}/solution/controls",
        args: { params: { id: topicId } },
      });
      if (res.status !== 200) {
        throw new Error("Loading the solution controls failed.");
      }

      return await res.json();
    },
    queryKey: forumQueryKeys.topicSolutionControls(userId, topicId),
    staleTime: OPERATIONAL_STALE_TIME,
  });

export type TopicSolutionControls = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof topicSolutionControlsQueryOptions>["queryFn"]>
  >
>;

/**
 * The outcome of a solution change: `conflict` carries the state someone
 * else left, so the page can refresh to it.
 */
export type SolutionChangeOutcome =
  | { controls: TopicSolutionControls; kind: "conflict" }
  | { controls: TopicSolutionControls; kind: "done" }
  | { kind: "error"; status: number };

/**
 * Marks `commentId` as the topic's solution, replaces the current one, or -
 * with `null` - removes it. `expectedVersion` is the `version` the controls
 * last returned.
 */
export const saveTopicSolution = async (
  topicId: number,
  commentId: null | number,
  expectedVersion: number,
): Promise<SolutionChangeOutcome> => {
  const res =
    commentId === null
      ? await fetcher({
          plugin: manifest.id,
          method: "delete",
          module: "forum",
          path: "/topics/{id}/solution",
          args: { params: { id: topicId }, query: { expectedVersion } },
        })
      : await fetcher({
          plugin: manifest.id,
          method: "put",
          module: "forum",
          path: "/topics/{id}/solution",
          args: {
            body: { commentId, expectedVersion },
            params: { id: topicId },
          },
        });
  if (res.status === 200) return { controls: await res.json(), kind: "done" };
  if (res.status === 409) {
    return { controls: (await res.json()).current, kind: "conflict" };
  }

  return { kind: "error", status: res.status };
};

/**
 * After a change: the topic's summary, every feed (badges and the Solved and
 * Unsolved filters) and the member's controls.
 */
export const invalidateTopicSolution = async (
  queryClient: QueryClient,
  topicId: number,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: forumQueryKeys.topicSolution(topicId),
    }),
    queryClient.invalidateQueries({
      queryKey: forumQueryKeys.topicSolutionControlStates(),
    }),
    queryClient.invalidateQueries({ queryKey: forumQueryKeys.topicFeeds() }),
    invalidateTopicActivity(queryClient),
  ]);
};

/** Pages a topic's loader reads at most to bring its answer into the HTML. */
const ANSWER_MAX_PAGES = 5;

/**
 * Loads more pages of a topic's warmed comments until its answer is among
 * them, so the answer renders in its place on the server instead of behind
 * **Load more comments**. Reads at most {@link ANSWER_MAX_PAGES} pages in all;
 * past that, **View full answer** loads the rest when followed. Resolves with
 * the thread's pages as cached, or `undefined` when nothing is cached.
 */
export const queryCommentsThroughAnswer = async (
  queryClient: QueryClient,
  options: ReturnType<typeof topicCommentsQueryOptions>,
  answerId: null | number,
) => {
  const observer = new InfiniteQueryObserver(queryClient, options);
  let result = observer.getCurrentResult();
  const found = () =>
    result.data?.pages.some(page =>
      page.items.some(item => item.id === answerId),
    ) ?? false;
  while (
    answerId !== null &&
    result.hasNextPage &&
    (result.data?.pages.length ?? 0) < ANSWER_MAX_PAGES &&
    !found()
  ) {
    result = await observer.fetchNextPage();
    if (result.isFetchNextPageError) break;
  }

  return result.data;
};
