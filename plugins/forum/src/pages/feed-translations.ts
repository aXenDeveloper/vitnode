import type { QueryClient } from "@tanstack/react-query";

import {
  autoTranslateItem,
  loadAutoTranslateSnapshot,
} from "@vitnode/core/tanstack/auto-translate";

import { commentRef, topicRef } from "@/content/refs";
import { REPLY_EXCERPT_LENGTH, TOPIC_EXCERPT_LENGTH } from "@/feed-excerpts";

import type { FeedReply, FeedTopic, ForumTreeStats } from "./forum-data";

export const TOPIC_EXCERPTS = { body: TOPIC_EXCERPT_LENGTH };
export const REPLY_EXCERPTS = { body: REPLY_EXCERPT_LENGTH };

/** The most topics a loader reads translations of; the feed reads the rest. */
const MAX_LOADED_TOPICS = 50;

export const feedTopicFields = (topic: FeedTopic) => ({
  body: topic.excerpt,
  title: topic.title,
});

export const feedReplyFields = (reply: FeedReply) => ({ body: reply.excerpt });

/** What the cards of these topics show: each topic, and its first reply. */
export const feedTranslateItems = (topics: readonly FeedTopic[]) =>
  topics.flatMap(topic => [
    autoTranslateItem(topicRef.id, topic.id, feedTopicFields(topic), {
      excerpts: TOPIC_EXCERPTS,
    }),
    ...(topic.replies.first
      ? [
          autoTranslateItem(
            commentRef.id,
            topic.replies.first.id,
            feedReplyFields(topic.replies.first),
            { excerpts: REPLY_EXCERPTS },
          ),
        ]
      : []),
  ]);

/**
 * The saved translations a feed page shows on its first render: its cards,
 * and the titles of the newest posts in the forum list (`stats`).
 */
export const loadFeedTranslations = async (
  queryClient: QueryClient,
  {
    locale,
    stats = [],
    topics,
  }: {
    locale: string;
    stats?: readonly ForumTreeStats[];
    topics: readonly FeedTopic[];
  },
) =>
  await loadAutoTranslateSnapshot(queryClient, {
    items: () => {
      const loaded = topics.slice(0, MAX_LOADED_TOPICS);
      const ids = new Set(loaded.map(topic => topic.id));
      // A topic already in the feed brings its title with it.
      const titles = new Map(
        stats.flatMap(({ lastPost }) =>
          lastPost && !ids.has(lastPost.topic.id)
            ? [[lastPost.topic.id, lastPost.topic.title] as const]
            : [],
        ),
      );

      return [
        ...feedTranslateItems(loaded),
        ...[...titles].map(([id, title]) =>
          autoTranslateItem(topicRef.id, id, { title }),
        ),
      ];
    },
    locale,
  });
