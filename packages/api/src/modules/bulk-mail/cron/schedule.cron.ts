import { and, asc, eq, lte } from "drizzle-orm";

import { core_bulk_mails } from "@/database/bulk-mail";
import { buildCron } from "@/lib/cron";

import { startBulkMail } from "../lib/sending";

/** Mails started per tick; the rest wait a minute. */
const MAX_STARTS_PER_RUN = 10;

export const bulkMailScheduleCron = buildCron({
  name: "bulk-mail-schedule",
  description: "Start sending bulk mails whose scheduled time has come",
  schedule: "* * * * *",
  handler: async c => {
    const due = await c
      .get("db")
      .select({ id: core_bulk_mails.id })
      .from(core_bulk_mails)
      .where(
        and(
          eq(core_bulk_mails.status, "scheduled"),
          lte(core_bulk_mails.scheduledAt, new Date()),
        ),
      )
      .orderBy(asc(core_bulk_mails.scheduledAt))
      .limit(MAX_STARTS_PER_RUN);

    for (const { id } of due) {
      await startBulkMail(c, id, ["scheduled"]);
    }
  },
});
