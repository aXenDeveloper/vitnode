import { z } from "zod";

import type { QueueTaskPayload } from "@/lib/queue";

import { buildQueueTask } from "@/builders";
import { CONTENT_QUEUE_TASK_HISTORICAL_MAINTENANCE } from "@/content/const";

/** Records per task, so one task stays well within its lease. */
export const CONTENT_HISTORICAL_MAINTENANCE_BATCH = 100;

export const contentHistoricalMaintenanceQueueTask = buildQueueTask({
  name: CONTENT_QUEUE_TASK_HISTORICAL_MAINTENANCE,
  payload: z.object({
    items: z
      .array(
        z.object({
          contentTypeId: z.string().min(1),
          itemId: z.string().min(1),
          pluginId: z.string().min(1),
          v: z.literal(1),
          work: z.array(z.enum(["access", "publicReads", "search"])),
        }),
      )
      .min(1)
      .max(CONTENT_HISTORICAL_MAINTENANCE_BATCH),
  }),
  description:
    "Index records written by an import and expire the caches built without them. Announces nothing. Idempotent.",
  maxAttempts: 5,
  handler: async (c, payload) => {
    const { processContentHistoricalMaintenance } =
      await import("../../../content/server/historical-maintenance");
    await processContentHistoricalMaintenance(c, payload);
  },
});

export type ContentHistoricalMaintenancePayload = QueueTaskPayload<
  typeof contentHistoricalMaintenanceQueueTask
>;
