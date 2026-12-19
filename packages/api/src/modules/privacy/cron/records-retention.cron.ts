import { deleteExpiredCookieConsentRecords } from "@/lib/cookie-consent.server";
import { buildCron } from "@/lib/cron";

/**
 * Deletes cookie consent records whose choice expired more than
 * `privacy.recordRetentionDays` ago, in bounded batches.
 */
export const cookieConsentRetentionCron = buildCron({
  name: "cookie-consent-retention",
  description:
    "Delete cookie consent records older than the retention period after their choice expired",
  schedule: "17 4 * * *",
  handler: async c => {
    await deleteExpiredCookieConsentRecords(c);
  },
});
