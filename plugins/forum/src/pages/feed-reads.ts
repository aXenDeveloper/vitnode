import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { FeedTopic } from "./forum-data";

import {
  forumQueryKeys,
  invalidateTopicReads,
  markAllTopicsRead,
  markTopicsRead,
  topicReadsQueryOptions,
} from "./forum-queries";

/**
 * Where the signed-in member stands with one topic:
 * - `unread`: never opened (and posted after their last "mark all read").
 * - `updated`: read, but it has `newReplies` replies since.
 * - `read`: read, nothing new.
 * - `unknown`: a guest, or the read state is still loading - shown as unread
 *   but without a marker.
 */
export type TopicReadState =
  | { kind: "read" }
  | { kind: "unknown" }
  | { kind: "unread" }
  | { kind: "updated"; newReplies: number };

/**
 * The signed-in member's read state for a feed's pages, one private request
 * per page, with the two ways to change it. Guests get `unknown` everywhere
 * and no requests.
 */
export const useFeedReads = (pages: FeedTopic[][]) => {
  const t = useTranslations("@vitnode/forum.forums");
  const queryClient = useQueryClient();
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  // Empty pages (no revealed topics yet, an empty forum) would all share one
  // query key, and they have nothing to ask about.
  const filled = pages.filter(topics => topics.length > 0);
  const results = useQueries({
    queries: filled.map(topics => ({
      ...topicReadsQueryOptions(
        userId ?? 0,
        topics.map(topic => topic.id),
      ),
      enabled: userId !== null,
    })),
  });

  const states = new Map<number, TopicReadState>();
  filled.forEach((topics, index) => {
    const counts = results[index]?.data;
    for (const topic of topics) {
      if (userId === null || !counts) {
        states.set(topic.id, { kind: "unknown" });
        continue;
      }
      const readCount = counts.get(topic.id);
      states.set(
        topic.id,
        readCount === undefined
          ? { kind: "unread" }
          : topic.commentCount > readCount
            ? { kind: "updated", newReplies: topic.commentCount - readCount }
            : { kind: "read" },
      );
    }
  });

  const stateOf = (topic: FeedTopic): TopicReadState =>
    states.get(topic.id) ?? { kind: "unknown" };

  /** Marks topics read at once, then tells the server; undone if it fails. */
  const markRead = async (topics: FeedTopic[]) => {
    queryClient.setQueriesData<Map<number, number>>(
      { queryKey: forumQueryKeys.reads() },
      old => {
        if (!old) return old;
        const next = new Map(old);
        for (const topic of topics) next.set(topic.id, topic.commentCount);

        return next;
      },
    );
    try {
      await markTopicsRead(topics.map(topic => topic.id));
    } catch {
      toast.error(t("errors.title"), { description: t("errors.unknown") });
      await invalidateTopicReads(queryClient);
    }
  };

  /** "Mark all read": everything until now, in every forum. */
  const markAllRead = async () => {
    try {
      await markAllTopicsRead();
    } catch {
      toast.error(t("errors.title"), { description: t("errors.unknown") });

      return;
    }
    await invalidateTopicReads(queryClient);
    toast.success(t("feed.mark_all_read.done_title"), {
      description: t("feed.mark_all_read.done_desc"),
    });
  };

  return {
    markAllRead,
    markRead,
    signedIn: userId !== null,
    stateOf,
  };
};

export type FeedReads = ReturnType<typeof useFeedReads>;

/**
 * Marks a topic read for the signed-in member while they are on its page:
 * when they arrive, and again when they leave, so replies they read (or
 * wrote) there do not come back to them as new. Does nothing for guests.
 */
export const useMarkTopicRead = (topicId: number) => {
  const queryClient = useQueryClient();
  const session = useSessionQuery();
  const signedIn = Boolean(session.data?.user);

  React.useEffect(() => {
    if (!signedIn) return;
    const mark = async () => {
      try {
        await markTopicsRead([topicId]);
        await invalidateTopicReads(queryClient);
      } catch {
        // Read state is a convenience: a failed mark is retried next visit.
      }
    };
    void mark();

    return () => {
      void mark();
    };
  }, [queryClient, signedIn, topicId]);
};
