import { buildModule } from "@/builders";

import { webhookDeliveriesRetentionCron } from "./cron/retention.cron";
import { webhookDeliverTask } from "./tasks/deliver.task";

/** Background work of outgoing webhooks; the AdminCP routes live in `admin/webhooks`. */
export const webhooksModule = buildModule({
  name: "webhooks",
  routes: [],
  cronJobs: [webhookDeliveriesRetentionCron],
  queueTasks: [webhookDeliverTask],
});
