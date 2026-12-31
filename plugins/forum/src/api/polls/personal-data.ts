import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { eq } from "drizzle-orm";

import { forum_topic_passages } from "@/database/passages";
import { forum_poll_ballots } from "@/database/polls";

import { exportMemberBallots } from "./service";

/**
 * A member's poll ballots in their data download - the question and what they
 * chose - and erased with their account. Erasing deletes the ballot and its
 * selections, so the totals (counted live from the rows) drop that vote.
 */
export const forumPollPersonalData = definePersonalData({
  export: async ({ c, userId }) => ({
    pollBallots: await exportMemberBallots(c.get("db"), userId),
    protectedPassages: await c
      .get("db")
      .select({
        topicId: forum_topic_passages.topicId,
        rule: forum_topic_passages.rule,
        text: forum_topic_passages.text,
      })
      .from(forum_topic_passages)
      .where(eq(forum_topic_passages.authorId, userId)),
  }),
  erase: async ({ tx, userId }) => {
    await tx
      .delete(forum_topic_passages)
      .where(eq(forum_topic_passages.authorId, userId));
    // Selections go with their ballot (composite foreign key, cascade).
    await tx
      .delete(forum_poll_ballots)
      .where(eq(forum_poll_ballots.userId, userId));
  },
});
