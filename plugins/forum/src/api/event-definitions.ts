import { z } from "zod";

import { defineEvent } from "@/api/builders";

const zodTopicPinPayload = z.object({
  /** The moderator who pinned or unpinned it. */
  actorId: z.number().int().positive(),
  /** The forum the topic is pinned in. */
  forumId: z.number().int().positive(),
  topicId: z.number().int().positive(),
});

/** A moderator pinned a topic to the top of its forum. Emitted after the write. */
export const forumTopicPinnedEvent = defineEvent({
  name: "forum.topic.pinned",
  payload: zodTopicPinPayload,
  webhook: { description: "@vitnode/forum.webhooks.events.topic_pinned" },
});

/** A moderator unpinned a topic. Emitted after the write. */
export const forumTopicUnpinnedEvent = defineEvent({
  name: "forum.topic.unpinned",
  payload: zodTopicPinPayload,
  webhook: { description: "@vitnode/forum.webhooks.events.topic_unpinned" },
});
