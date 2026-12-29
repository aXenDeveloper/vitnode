import type { Context } from "hono";

import { z } from "zod";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { buildQueueTask } from "@/builders";
import { runAnalyticsRefresh } from "@/lib/analytics/refresh";
import { QueueDeferError } from "@/lib/queue";

export const analyticsRefreshTask = buildQueueTask({
  name: "analytics-refresh",
  description:
    "Go on building the daily active member totals the analytics-refresh job did not finish",
  payload: z.object({}),
  handler: async c => {
    const { remaining } = await runAnalyticsRefresh(c);
    if (remaining > 0) {
      throw new QueueDeferError(
        new Date(),
        `${String(remaining)} days left to build`,
      );
    }
  },
});

/**
 * Queues a refresh for the next queue run instead of the next ten-minute job.
 * One waiting task is enough: it builds whatever is left when it runs.
 */
export const dispatchAnalyticsRefresh = async (
  c: Context<EnvVitNode>,
): Promise<void> => {
  await c
    .get("queue")
    .dispatch(analyticsRefreshTask, {}, { dedupeKey: "analytics-refresh" });
};
