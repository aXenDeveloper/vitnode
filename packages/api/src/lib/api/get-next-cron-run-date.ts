import { nextCronRun } from "./next-cron-run";

export const getNextCronRunDate = (
  schedule: string,
  lastRun: Date | null,
): Date | null => {
  try {
    return nextCronRun(schedule, lastRun);
  } catch (err) {
    // oxlint-disable-next-line no-console
    console.error(
      `\x1b[34m[VitNode]\x1b[0m \x1b[38;5;208mError parsing schedule for nextRun\x1b[0m: ${schedule}`,
      err,
    );

    return null;
  }
};
