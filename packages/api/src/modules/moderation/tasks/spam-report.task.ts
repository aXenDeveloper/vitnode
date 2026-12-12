import { z } from "zod";

import { buildQueueTask } from "@/builders";

export const spamReportQueueTask = buildQueueTask({
  name: "spam-report",
  payload: z.object({
    /** The submission a moderator approved as ham or rejected as spam. */
    submissionId: z.number().int().positive().nullable(),
    /** The member a moderator marked as a spammer. */
    userId: z.number().int().positive().nullable(),
    verdict: z.enum(["ham", "spam"]),
  }),
  description:
    "Report a moderator's decision back to the spam service, so services that learn get better",
  maxAttempts: 5,
  handler: async (c, payload) => {
    const { reportToSpamService } =
      await import("../../../lib/moderation/spam/report");
    await reportToSpamService(c, payload);
  },
});
