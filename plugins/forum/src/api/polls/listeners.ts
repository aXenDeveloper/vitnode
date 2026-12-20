import { contentEvent } from "@vitnode/api/content";
import { buildEventListener } from "@vitnode/api/lib/events";
import { and, eq, isNotNull, isNull, lte } from "drizzle-orm";

import { topicContentType } from "@/content/topic";
import { forum_polls } from "@/database/polls";

import { afterPollChange } from "./effects";
import { hasBallots } from "./service";

/**
 * When a topic is published - live at once, or approved by a moderator - its
 * poll's deadline is checked again. A deadline that passed while the topic
 * waited is never published as an already-closed poll: the poll is held,
 * hidden from readers, until its author sets a new deadline or removes it.
 */
const holdExpiredPoll = buildEventListener({
  event: contentEvent(topicContentType, "published"),
  name: "forum-poll-hold-expired",
  description: "Holds a poll whose deadline passed before its topic went live",
  handler: async (c, payload) => {
    const topicId = payload.contentId;
    const now = new Date();
    const [poll] = await c
      .get("db")
      .select({ id: forum_polls.id })
      .from(forum_polls)
      .where(
        and(
          eq(forum_polls.topicId, topicId),
          isNull(forum_polls.closedAt),
          isNull(forum_polls.heldAt),
          isNotNull(forum_polls.closesAt),
          lte(forum_polls.closesAt, now),
        ),
      )
      .limit(1);
    if (!poll || (await hasBallots(c.get("db"), poll.id))) return;

    await c
      .get("db")
      .update(forum_polls)
      .set({ heldAt: now, updatedAt: now })
      .where(eq(forum_polls.id, poll.id));
    await afterPollChange(c, { descriptor: true, topicId });
  },
});

/**
 * A topic that moved, was hidden, shown again, closed or reopened changes who
 * may vote and see the poll: open topic pages read it again, and the cached
 * descriptor expires.
 */
const refreshOnTopicChange = (
  ["moved", "hidden", "unhidden", "closed", "reopened", "unpublished"] as const
).map(action =>
  buildEventListener({
    event: contentEvent(topicContentType, action),
    name: `forum-poll-topic-${action}`,
    description: "Tells open topic pages to read their poll again",
    handler: async (c, payload) => {
      await afterPollChange(c, {
        descriptor: true,
        topicId: payload.contentId,
      });
    },
  }),
);

export const forumPollEventListeners = [
  holdExpiredPoll,
  ...refreshOnTopicChange,
];
