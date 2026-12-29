import { purgeExpiredContentTrash } from "@/content/server/trash/retention";
import { buildCron } from "@/lib/cron";

/**
 * The Recycle Bin's retention worker. Without it nothing is purged on its
 * own: trashed records simply stay restorable until staff purge them.
 */
export const contentTrashRetentionCron = buildCron({
  name: "content-trash-retention",
  description:
    "Permanently delete Recycle Bin entries whose retention ran out, a bounded batch per run, retrying failures and leaving uninstalled content types untouched.",
  // Hourly, off the hour.
  schedule: "53 * * * *",
  handler: async c => {
    const result = await purgeExpiredContentTrash(c);
    if (result.purged + result.failed + result.uninstalled === 0) return;

    await c
      .get("log")
      .debug(
        `[content-trash-retention] purged ${result.purged}, failed ${result.failed}, skipped ${result.skipped}, left ${result.uninstalled} of uninstalled content types.`,
      );
  },
});
