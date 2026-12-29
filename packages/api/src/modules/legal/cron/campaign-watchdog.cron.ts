import { ne } from "drizzle-orm";

import { core_legal_email_campaigns } from "@/database/legal";
import { buildCron } from "@/lib/cron";
import { settleLegalCampaign } from "@/lib/legal-campaign.server";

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
      .select({ versionId: core_legal_email_campaigns.versionId })
      .from(core_legal_email_campaigns)
      .where(ne(core_legal_email_campaigns.status, "done"));
    await Promise.all(
      campaigns.map(async ({ versionId }) => {
        const { status } = await settleLegalCampaign(db, versionId);
        if (status === "done") return;
        await c
          .get("queue")
          .dispatch(
            legalCampaignTask,
            { versionId },
            { dedupeKey: legalCampaignDedupeKey(versionId) },
          );
      }),
    );
  },
});
