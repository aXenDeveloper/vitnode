import { z } from "zod";

import { buildQueueTask } from "@/builders";

export const contentTranslateQueueTask = buildQueueTask({
  name: "content-translate",
  payload: z.object({
    manual: z.boolean().optional(),
    jobIds: z.array(z.number().int().positive()).min(1).max(120),
  }),
  description:
    "Machine-translate queued fields of public records into readers' languages",
  maxAttempts: 5,
  leaseSeconds: 10 * 60,
  handler: async (c, { jobIds, manual }) => {
    const { processAutoTranslateJobs } =
      await import("../../../lib/content-translation/worker");
    await processAutoTranslateJobs(c, jobIds, manual);
  },
});
