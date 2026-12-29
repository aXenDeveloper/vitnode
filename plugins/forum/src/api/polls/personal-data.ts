import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { and, count, eq, inArray } from "drizzle-orm";

import { forum_poll_ballots } from "@/database/polls";

import { exportMemberBallots } from "./service";

/**
 * A member's poll ballots in their data download - the question and what they
 * chose - and erased with their account. Erasing deletes the ballot and its
 * selections, so the totals (counted live from the rows) drop that vote.
 */
export const forumPollPersonalData = definePersonalData({
  previewMerge: async ({ c, sourceId, targetId }) => {
    const db = c.get("db");
    const ballots = forum_poll_ballots;
    const targetPolls = db
      .select({ pollId: ballots.pollId })
      .from(ballots)
      .where(eq(ballots.userId, targetId));
    const [source] = await db
      .select({ records: count() })
      .from(ballots)
      .where(eq(ballots.userId, sourceId));
    const [shared] = await db
      .select({ conflicts: count() })
      .from(ballots)
      .where(
        and(
          eq(ballots.userId, sourceId),
          inArray(ballots.pollId, targetPolls),
        ),
      );

    return {
      records: source?.records ?? 0,
      conflicts: shared?.conflicts ?? 0,
    };
  },
  export: async ({ c, userId }) => ({
    pollBallots: await exportMemberBallots(c.get("db"), userId),
  }),
  erase: async ({ tx, userId }) => {
    // Selections go with their ballot (composite foreign key, cascade).
    await tx
      .delete(forum_poll_ballots)
      .where(eq(forum_poll_ballots.userId, userId));
  },
});
