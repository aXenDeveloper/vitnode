import { createWebSocketChannel } from "@vitnode/api/ws/types";

/**
 * What the forum pushes to every browser when a topic may have become public
 * (created, published, restored or shown again). It carries no data - not the
 * topic, not its forum - so nothing leaks from forums a reader cannot see: an
 * open feed asks the API for its newest topics, with the reader's own access,
 * and finds out itself whether anything is new. Browser-safe.
 */
export interface ForumFeedLiveMessage {
  type: "topics";
}

/** The forum's live feed channel, on the shared WebSocket. Server push only. */
export const forumFeedLiveChannel = createWebSocketChannel<
  never,
  ForumFeedLiveMessage
>({ pluginId: "@vitnode/forum", module: "forum", id: "feed" });
