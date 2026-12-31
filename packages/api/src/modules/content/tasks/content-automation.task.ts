import { z } from "zod";

import { buildQueueTask } from "@/builders";
import { CONTENT_ID_KEY_LENGTH } from "@/content/const";

export const contentAutomationTask = buildQueueTask({
  name: "content-automation",
  payload: z.object({
    contentTypeId: z.string().min(1).max(100),
    itemId: z.string().min(1).max(CONTENT_ID_KEY_LENGTH),
    generation: z.uuid(),
  }),
  maxAttempts: 5,
  description: "Run an editorial rule only while the same timer is still due.",
  handler: async (c, payload) => {
    const { runAutomation } = await import("../lib/run-automation");
    await runAutomation(c, payload);
  },
});
