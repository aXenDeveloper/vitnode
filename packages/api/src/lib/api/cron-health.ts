import { getNextCronRunDate } from "./get-next-cron-run-date";

const CRON_OVERDUE_GRACE_MS = 15 * 60 * 1000;

export interface CronJobTiming {
  createdAt: Date;
  lastRun: Date | null;
  schedule: string;
}

export interface CronHealth {
  jobs: number;
  lastRun: Date | null;
  nextRun: Date | null;
  overdueJobs: number;
  stale: boolean;
}

const getCronJobDueAt = (job: CronJobTiming): Date | null =>
  getNextCronRunDate(job.schedule, job.lastRun ?? job.createdAt);

const isPastGrace = (dueAt: Date | null, now: Date): boolean =>
  !!dueAt && now.getTime() - dueAt.getTime() > CRON_OVERDUE_GRACE_MS;

export const isCronJobOverdue = (
  job: CronJobTiming,
  now: Date = new Date(),
): boolean => isPastGrace(getCronJobDueAt(job), now);

export const getCronHealth = (
  jobs: CronJobTiming[],
  now: Date = new Date(),
): CronHealth => {
  let lastRun: Date | null = null;
  let nextRun: Date | null = null;
  let earliestOverdue: Date | null = null;
  let overdueJobs = 0;

  for (const job of jobs) {
    if (job.lastRun && (!lastRun || job.lastRun > lastRun)) {
      lastRun = job.lastRun;
    }
    const dueAt = getCronJobDueAt(job);
    if (!dueAt) continue;
    if (isPastGrace(dueAt, now)) {
      overdueJobs++;
      if (!earliestOverdue || dueAt < earliestOverdue) earliestOverdue = dueAt;
    } else if (!nextRun || dueAt < nextRun) {
      nextRun = dueAt;
    }
  }

  return {
    jobs: jobs.length,
    lastRun,
    nextRun,
    overdueJobs,
    stale: !!earliestOverdue && (!lastRun || lastRun < earliestOverdue),
  };
};
