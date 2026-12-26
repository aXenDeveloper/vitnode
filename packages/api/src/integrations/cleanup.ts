import { buildCron } from "@/lib/cron";

import { integrationStore } from "./store";

/** The active registry denies removed permissions immediately. Prune their state hourly. */
export const integrationCleanupCron = buildCron({
  name: "integration-cleanup",
  description:
    "Remove expired OAuth attempts and permissions no longer declared by plugins",
  schedule: "23 * * * *",
  handler: async c => {
    const registry = c.get("core").integrations;
    // A missing registry is not evidence that every plugin has been removed.
    if (registry) await integrationStore(c).reconcile(registry);
  },
});
