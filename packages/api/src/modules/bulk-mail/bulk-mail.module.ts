import { buildModule } from "@/builders";

import { bulkMailScheduleCron } from "./cron/schedule.cron";
import { bulkMailBatchQueueTask } from "./tasks/batch.task";

/**
 * The background half of bulk mail: the batch task and the cron that starts
 * scheduled mails. Its routes live in the `admin/bulk-mail` module and the
 * unsubscribe routes in `users`.
 */
export const bulkMailModule = buildModule({
  name: "bulk-mail",
  routes: [],
  cronJobs: [bulkMailScheduleCron],
  queueTasks: [bulkMailBatchQueueTask],
});
