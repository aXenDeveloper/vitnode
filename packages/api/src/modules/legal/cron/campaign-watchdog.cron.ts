import { and, eq, ne, or } from "drizzle-orm";

import {
  core_legal_email_campaigns,
  core_legal_email_deliveries,
} from "@/database/legal";
import { buildCron } from "@/lib/cron";

import {
  legalCampaignDedupeKey,
  legalCampaignTask,
} from "../tasks/campaign.task";

/**
 * Restarts legal announcement campaigns that are not finished but have no
 * run waiting - for example after a run used up its attempts during a
 * provider outage. Harmless when a run is already queued: the dispatch is
 * deduplicated per campaign.
 */
export const legalCampaignWatchdogCron = buildCron({
  name: "legal-campaign-watchdog",
  description: "Resume legal document announcement emails that stopped",
  schedule: "*/15 * * * *",
  handler: async c => {
    const db = c.get("db");
    const campaigns = await db
      .select({
        versionId: core_legal_email_campaigns.versionId,
        status: core_legal_email_campaigns.status,
      })
      .from(core_legal_email_campaigns)
      .where(ne(core_legal_email_campaigns.status, "done"));
    for (const campaign of campaigns) {
      if (campaign.status === "sending") {
        const [open] = await db
          .select({ id: core_legal_email_deliveries.id })
          .from(core_legal_email_deliveries)
          .where(
            and(
              eq(core_legal_email_deliveries.versionId, campaign.versionId),
              or(
                eq(core_legal_email_deliveries.status, "queued"),
                eq(core_legal_email_deliveries.status, "attempted"),
              ),
            ),
          )
          .limit(1);
        if (!open) {
          await db
            .update(core_legal_email_campaigns)
            .set({ completedAt: new Date(), status: "done" })
            .where(
              eq(core_legal_email_campaigns.versionId, campaign.versionId),
            );
          continue;
        }
      }
      await c
        .get("queue")
        .dispatch(
          legalCampaignTask,
          { versionId: campaign.versionId },
          { dedupeKey: legalCampaignDedupeKey(campaign.versionId) },
        );
    }
  },
});
