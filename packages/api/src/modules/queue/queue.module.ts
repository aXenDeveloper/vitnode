import { buildModule } from "@/builders";

import { processQueueCron } from "./cron/process-queue.cron";
import { sendEmailQueueTask } from "./tasks/send-email.task";
import { storageRecoveryTask } from "./tasks/storage-recovery.task";

export const queueModule = buildModule({
  name: "queue",
  routes: [],
  cronJobs: [processQueueCron],
  queueTasks: [sendEmailQueueTask, storageRecoveryTask],
});
