import { Cron } from "croner";

/**
 * The first run of `schedule` after `lastRun`, or after the epoch when the job
 * never ran. `null` when the schedule never fires, such as `0 0 31 2 *`.
 *
 * @throws When `schedule` is not a cron expression with 5 or 6 fields.
 */
export const nextCronRun = (
  schedule: string,
  lastRun: Date | null,
): Date | null =>
  new Cron(schedule, {
    mode: "5-or-6-parts",
    // Accepts `5/15`, a step from a start value.
    sloppyRanges: true,
  }).nextRun(lastRun ?? new Date(0));
