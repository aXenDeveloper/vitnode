import {
  runAnalyticsReconcile,
  runAnalyticsRefresh,
} from "@/lib/analytics/refresh";
import { buildCron } from "@/lib/cron";

import {
  ANALYTICS_REFRESH_DEDUPE_KEY,
  analyticsRefreshTask,
} from "../tasks/analytics-refresh.task";

export const analyticsRefreshCron = buildCron({
  name: "analytics-refresh",
  description:
    "Build the daily, weekly and monthly active member totals of new and changed days",
  schedule: "7-59/10 * * * *",
  handler: async c => {
    const { remaining } = await runAnalyticsRefresh(c);
    if (remaining === 0) return;

    await c
      .get("queue")
      .dispatch(
        analyticsRefreshTask,
        {},
        { dedupeKey: ANALYTICS_REFRESH_DEDUPE_KEY },
      );
  },
});

export const analyticsReconcileCron = buildCron({
  name: "analytics-reconcile",
  description:
    "Delete collected analytics data older than analytics.retentionDays in the API config and check the active member totals",
  schedule: "33 3 * * *",
  handler: runAnalyticsReconcile,
});
