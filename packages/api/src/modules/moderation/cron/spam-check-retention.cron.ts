import { and, isNotNull, lt } from "drizzle-orm";

import { core_content_submissions } from "@/database/content-submissions";
import { buildCron } from "@/lib/cron";
import { SPAM_CHECK_RETENTION_DAYS } from "@/lib/moderation/spam/const";

export const spamCheckRetentionCron = buildCron({
  name: "spam-check-retention",
  description: `Forget what the spam service was asked (text, email and IP) on submissions older than ${SPAM_CHECK_RETENTION_DAYS} days`,
  schedule: "35 3 * * *",
  handler: async c => {
    const cutoff = new Date(
      Date.now() - SPAM_CHECK_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    await c
      .get("db")
      .update(core_content_submissions)
      .set({ spamCheck: null })
      .where(
        and(
          isNotNull(core_content_submissions.spamCheck),
          lt(core_content_submissions.createdAt, cutoff),
        ),
      );
  },
});
