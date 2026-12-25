import type { Client } from "../lib/client";

import { answerOf, api, CORE_PLUGIN } from "../lib/client";

const JOB = "analytics-refresh";
const CRONS = api(CORE_PLUGIN, "/admin/advanced/cron");

/**
 * Runs the site's own refresh job until every finished day is counted, then
 * asks the reports' API whether it can be read. Returns `false`, and says why,
 * when the numbers are not ready.
 */
export const refreshAnalytics = async (
  admin: Client,
  {
    log,
    waiting,
  }: {
    log: (line: string) => void;
    /** Finished days not counted yet. */
    waiting: () => Promise<number>;
  },
): Promise<boolean> => {
  // One run counts a bounded number of days, so a year takes a few.
  let left = Number.POSITIVE_INFINITY;
  for (let run = 0; run < 12 && left > 0; run++) {
    const jobs = await admin.request<{
      edges?: { id: number; name: string }[];
    }>(`${CRONS}?first=100`);
    const job = jobs.data.edges?.find(({ name }) => name === JOB);
    if (!jobs.ok || !job) {
      log(
        `The ${JOB} job is not registered${jobs.ok ? "" : ` (${answerOf(jobs)})`}: the numbers appear once it has run.`,
      );

      return false;
    }
    const result = await admin.request(`${CRONS}/${String(job.id)}`, {
      method: "POST",
    });
    if (!result.ok) {
      log(
        `The ${JOB} job failed (${answerOf(result)}); it runs again by itself.`,
      );

      return false;
    }
    left = await waiting();
  }
  if (left > 0) {
    log(`${String(left)} days are still waiting; the ${JOB} job goes on.`);

    return false;
  }

  const capabilities = await admin.request(
    api(CORE_PLUGIN, "/admin/analytics/capabilities"),
  );
  if (!capabilities.ok) {
    log(`The reports cannot be read yet: ${answerOf(capabilities)}`);
  }

  return capabilities.ok;
};
