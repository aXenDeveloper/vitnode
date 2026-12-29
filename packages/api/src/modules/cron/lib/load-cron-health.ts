import type { drizzle } from "drizzle-orm/postgres-js";

import type { CronHealth } from "@/lib/api/cron-health";

import { core_cron } from "@/database/cron";

export const loadCronHealth = async (
  db: ReturnType<typeof drizzle>,
): Promise<CronHealth> => {
  const [{ getCronHealth }, jobs] = await Promise.all([
    import("@/lib/api/cron-health"),
    db
      .select({
        createdAt: core_cron.createdAt,
        lastRun: core_cron.lastRun,
        schedule: core_cron.schedule,
      })
      .from(core_cron),
  ]);

  return getCronHealth(jobs);
};
