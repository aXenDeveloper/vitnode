import { z } from "zod";

import { buildQueueTask } from "@/builders";

export const spamHideContentQueueTask = buildQueueTask({
  name: "spam-hide-content",
  payload: z.object({
    /** The moderator who marked the member; recorded as the one who hid. */
    actorUserId: z.number().int().positive(),
    sanctionId: z.number().int().positive().optional(),
    userId: z.number().int().positive(),
  }),
  description:
    "Hide every published record of a member marked as a spammer, through the regular visibility path so each can be unhidden",
  maxAttempts: 3,
  leaseSeconds: 15 * 60,
  handler: async (c, payload) => {
    const { hideSpammerContent } = await import("../lib/spammer-content");
    await hideSpammerContent(c, payload);
  },
});
