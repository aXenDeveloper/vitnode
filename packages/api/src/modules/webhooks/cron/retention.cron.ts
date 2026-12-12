import { and, lt, ne } from "drizzle-orm";

import { core_webhook_deliveries } from "@/database/webhooks";
import { buildCron } from "@/lib/cron";
import { WEBHOOK_LIMITS } from "@/lib/webhooks/const";

export const webhookDeliveriesRetentionCron = buildCron({
  name: "webhook-deliveries-retention",
  description: `Delete finished webhook deliveries older than ${String(WEBHOOK_LIMITS.retentionDays)} days`,
  schedule: "20 4 * * *",
  handler: async c => {
    const cutoff = new Date(
      Date.now() - WEBHOOK_LIMITS.retentionDays * 24 * 60 * 60 * 1000,
    );
    await c
      .get("db")
      .delete(core_webhook_deliveries)
      .where(
        and(
          lt(core_webhook_deliveries.createdAt, cutoff),
          ne(core_webhook_deliveries.status, "pending"),
        ),
      );
  },
});
