import { z } from "zod";

import { buildQueueTask } from "@/builders";
import { runAnalyticsRefresh } from "@/lib/analytics/refresh";
import { QueueDeferError } from "@/lib/queue";

/** One waiting refresh is enough: it builds whatever is left when it runs. */
export const ANALYTICS_REFRESH_DEDUPE_KEY = "analytics-refresh";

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
