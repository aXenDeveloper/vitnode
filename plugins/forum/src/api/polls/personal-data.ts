import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { eq } from "drizzle-orm";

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
  }),
  erase: async ({ tx, userId }) => {
    // Selections go with their ballot (composite foreign key, cascade).
    await tx
      .delete(forum_poll_ballots)
      .where(eq(forum_poll_ballots.userId, userId));
  },
});
