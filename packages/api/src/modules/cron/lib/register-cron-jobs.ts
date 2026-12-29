import type { drizzle } from "drizzle-orm/postgres-js";

import type { CronJobConfig } from "@/lib/cron";

import { core_cron } from "@/database/cron";

export async function registerCronJobs(
  db: ReturnType<typeof drizzle>,
  cronJobs: CronJobConfig[],
) {
  const [
    cronFromDb,
    { cleanupOutdatedCronJobs, processCronJobs, updateCronJobs },
  ] = await Promise.all([
    db.select().from(core_cron),
    import("./process-cron-jobs"),
  ]);
  await cleanupOutdatedCronJobs(db, cronFromDb, cronJobs);

  const { newJobs, jobsToUpdate } = processCronJobs(cronJobs, cronFromDb);

  if (newJobs.length > 0) {
    await db.insert(core_cron).values(
      newJobs.map(job => ({
        name: job.name,
        description: job.description ?? null,
        lastRun: null,
        nextRun: null,
        pluginId: job.pluginId,
        module: job.module,
        schedule: job.schedule,
      })),
    );
  }

  await updateCronJobs(db, jobsToUpdate);
}
