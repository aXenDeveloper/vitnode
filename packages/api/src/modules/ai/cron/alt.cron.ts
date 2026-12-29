import { ALT_QUEUE, detectMissingAlt } from "@/lib/ai/alt";
import { buildCron } from "@/lib/cron";

import {
  CONTENT_TRANSLATE_QUEUE,
  processQueueTasks,
} from "../../queue/lib/process-queue-tasks";

export const altDetectCron = buildCron({
  name: "ai-alt-detect",
  description: "Queue images that are missing alt text in a site language",
  schedule: "0 * * * *",
  handler: async c => {
    await detectMissingAlt(c);
  },
});

export const aiQueueCron = buildCron({
  name: "ai-queue",
  description: "Process queued AI tasks (translations and automatic alt text)",
  schedule: "* * * * *",
  handler: async c => {
    await Promise.all([
      processQueueTasks(c, {
        batchSize: 4,
        concurrency: 2,
        lockKey: "queue:process:translations",
        queues: [CONTENT_TRANSLATE_QUEUE],
      }),
      processQueueTasks(c, {
        // Paid model calls: two tasks a minute, one at a time, rather than
        // draining the queue like the default worker does.
        batchSize: 2,
        concurrency: 1,
        maxBatches: 1,
        lockKey: "queue:process:ai",
        queues: [ALT_QUEUE],
      }),
    ]);
  },
});
