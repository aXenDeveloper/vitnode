import { contentEvent } from "@vitnode/api/content";
import { contentContainerDeletedEvent } from "@vitnode/api/events/content-containers";
import { buildEventListener } from "@vitnode/api/lib/events";

import { commentContentType } from "@/content/comment";
import { forumContainers } from "@/content/forums";
import { topicContentType } from "@/content/topic";
import { forumFeedLiveChannel } from "@/live";

import { invalidateForumStats } from "./stats-cache";

const description = "Expires the cached forum and topic stats";

/**
 * Every action that can change a count, a "last comment" time or a forum's
 * newest topic. A topic `updated` covers a move between forums and a new title
 * or slug on the newest topic; a comment `updated` only matters when it moved
 * to another topic - a body edit changes no stat.
 */
const topicActions = [
  "created",
  "deleted",
  "hidden",
  "published",
  "restored",
  "trashed",
  "unhidden",
  "unpublished",
  "untrashed",
] as const;

const commentActions = [
  "created",
  "deleted",
  "hidden",
  "published",
  "trashed",
  "unhidden",
  "unpublished",
  "untrashed",
] as const;

export const forumStatsEventListeners = [
  ...topicActions.map(action =>
    buildEventListener({
      event: contentEvent(topicContentType, action),
      name: `forum-stats-topic-${action}`,
      description,
      handler: async c => {
        await invalidateForumStats(c);
      },
    }),
  ),
  buildEventListener({
    event: contentEvent(topicContentType, "updated"),
    name: "forum-stats-topic-updated",
    description,
    handler: async (c, payload) => {
      // Authors and excerpts are hydrated on every request. Only the forum,
      // title and slug are part of the cached statistics.
      if (
        !payload.changedFields.some(
          field => field === "forum" || field === "title" || field === "slug",
        )
      )
        return;

      await invalidateForumStats(c);
    },
  }),
  ...commentActions.map(action =>
    buildEventListener({
      event: contentEvent(commentContentType, action),
      name: `forum-stats-comment-${action}`,
      description,
      handler: async c => {
        await invalidateForumStats(c);
      },
    }),
  ),
  ...(["updated", "restored"] as const).map(action =>
    buildEventListener({
      event: contentEvent(commentContentType, action),
      name: `forum-stats-comment-${action}`,
      description,
      handler: async (c, payload) => {
        if (!payload.changedFields.includes("topic")) return;

        await invalidateForumStats(c);
      },
    }),
  ),
  buildEventListener({
    event: contentContainerDeletedEvent,
    name: "forum-stats-forum-deleted",
    description,
    handler: async (c, payload) => {
      if (payload.definitionId !== forumContainers.id) return;

      await invalidateForumStats(c);
    },
  }),
];

/**
 * Tells every open feed that a topic may have become public, so it can check
 * for new topics. A hint without data: see {@link forumFeedLiveChannel}.
 */
export const forumFeedLiveEventListeners = (
  ["created", "published", "restored", "unhidden"] as const
).map(action =>
  buildEventListener({
    event: contentEvent(topicContentType, action),
    name: `forum-feed-live-topic-${action}`,
    description: "Tells open feeds to check for new topics",
    handler: c => {
      c.get("realtime").broadcast(forumFeedLiveChannel, { type: "topics" });
    },
  }),
);
