import type { QueryClient } from "@tanstack/react-query";

import { queryOptions } from "@tanstack/react-query";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { manifest } from "@/manifest.gen";
import {
  type ForumPollDescriptor,
  type ForumPollState,
  zodForumPollDescriptor,
  zodForumPollState,
} from "@/polls/read-contract";

// Small and import-safe: the topic page's loader reads it without the poll UI.

const all = ["forum", "poll"] as const;

export const forumPollKeys = {
  all: () => all,
  /** The poll as every reader sees it: shared, never a count. */
  descriptor: (topicId: number) => [...all, topicId, "descriptor"] as const,
  /** The viewer's own state; keyed by user so nobody reads another's. */
  viewer: (topicId: number, userId: null | number) =>
    [...all, topicId, "viewer", userId] as const,
  topic: (topicId: number) => [...all, topicId] as const,
  grants: (userId: null | number) => [...all, "grants", userId] as const,
};

/** A topic's poll descriptor, or `null` when it has none the reader sees. */
export const pollDescriptorQueryOptions = (topicId: number, read = fetcher) =>
  queryOptions({
    queryFn: async (): Promise<ForumPollDescriptor | null> => {
      const res = await read({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/topics/{id}/poll",
        args: { params: { id: topicId } },
      });
      if (res.status !== 200) throw new Error("Loading the poll failed.");

      return zodForumPollDescriptor.nullable().parse((await res.json()).poll);
    },
    queryKey: forumPollKeys.descriptor(topicId),
    staleTime: 60_000,
  });

/**
 * The poll with the viewer's ballot and the totals they may see. Private:
 * never warmed on a render shared between visitors.
 */
export const pollViewerQueryOptions = (
  topicId: number,
  userId: null | number,
  read = fetcher,
) =>
  queryOptions({
    queryFn: async (): Promise<ForumPollState | null> => {
      const res = await read({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/topics/{id}/poll/viewer",
        args: { params: { id: topicId } },
      });
      if (res.status === 404) return null;
      if (res.status !== 200) throw new Error("Loading the poll failed.");

      return zodForumPollState.parse(await res.json());
    },
    queryKey: forumPollKeys.viewer(topicId, userId),
    staleTime: 0,
  });

/**
 * Whether to ask for a poll the shared descriptor leaves out: only the topic's
 * author and moderators may have a hidden one, and the server decides that.
 */
export const mayHaveHiddenPoll = (
  user: null | undefined | { id: number; isModerator: boolean },
  authorId: null | number,
): boolean => !!user && (user.isModerator || user.id === authorId);

/** Whether the signed-in member may start polls and vote. */
export const pollGrantsQueryOptions = (userId: null | number) =>
  queryOptions({
    enabled: userId !== null,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/polls/grants",
      });
      if (res.status !== 200) throw new Error("Loading poll grants failed.");

      return await res.json();
    },
    queryKey: forumPollKeys.grants(userId),
    staleTime: 5 * 60_000,
  });

/** Every cached read of one topic's poll, descriptor and viewer states alike. */
export const invalidateTopicPoll = async (
  queryClient: QueryClient,
  topicId: number,
) => {
  await queryClient.invalidateQueries({
    queryKey: forumPollKeys.topic(topicId),
  });
};
