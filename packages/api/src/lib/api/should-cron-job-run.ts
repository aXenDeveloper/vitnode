import { nextCronRun } from "./next-cron-run";

export const shouldCronJobRun = (
  schedule: string,
  lastRun: Date | null,
): boolean => {
  try {
    const nextScheduledRun = nextCronRun(schedule, lastRun);

    return nextScheduledRun !== null && nextScheduledRun <= new Date();
  } catch (err) {
    // oxlint-disable-next-line no-console
    console.error(
      `\x1b[34m[VitNode]\x1b[0m \x1b[38;5;208mError parsing schedule\x1b[0m: ${schedule}`,
      err,
    );

    return false;
  }
};
