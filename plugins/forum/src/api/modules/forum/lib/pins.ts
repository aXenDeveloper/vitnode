import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { recordContentActivity } from "@vitnode/api/content/server";

import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

/**
 * Pins a topic and adds the entry to its timeline, in the caller's
 * transaction. Checks no permission, expires no cache and emits nothing.
 */
export const writeTopicPin = async (
  c: Context,
  tx: ContentDatabase,
  {
    actorId,
    at,
    topicId,
  }: {
    actorId: null | number;
    /** When it was pinned, for an older pin. Now when left out. */
    at?: Date;
    topicId: number;
  },
): Promise<void> => {
  await tx
    .insert(forum_topic_pins)
    .values({ pinnedAt: at, pinnedById: actorId, topicId })
    .onConflictDoNothing();
  // The timeline under the topic's replies; its cache goes with the topics'
  // public list.
  await recordContentActivity(c, {
    action: "pinned",
    actorId,
    contentTypeId: topicContent.definition.id,
    createdAt: at,
    itemId: topicId,
    pluginId: manifest.id,
    tx,
  });
};
