import { z } from "zod";

import { buildQueueTask } from "@/builders";
import {
  fanOutLegalCampaign,
  sendLegalCampaignBatch,
  settleLegalCampaign,
} from "@/lib/legal-campaign.server";

/**
 * Delivers the announcement email of one legal document version. Written in
 * the announce transaction, so a committed version always has its campaign.
 *
 * Each run does one bounded step and dispatches the next: first the fan-out
 * pages (one delivery row per member, keyset by user id, plus the inbox
 * notification of a Privacy Policy version), then send batches
 * until every delivery settled. Steps are idempotent and safe to overlap,
 * so a crashed or duplicated run resumes where the rows say it stopped; the
 * `legal-campaign-watchdog` cron restarts a campaign whose chain broke.
 */
export const legalCampaignTask = buildQueueTask({
  name: "legal-campaign",
  description: "Send the announcement email of a legal document version.",
  payload: z.object({ versionId: z.number().int().positive() }),
  maxAttempts: 10,
  handler: async (c, { versionId }) => {
    const db = c.get("db");
    const fanOut = await fanOutLegalCampaign(c, versionId);
    if (!fanOut.done) {
      await c.get("queue").dispatch(legalCampaignTask, { versionId });

      return;
    }

    await sendLegalCampaignBatch(c, versionId);
    const left = await settleLegalCampaign(db, versionId);
    if (left.open > 0) {
      const now = Date.now();
      await c
        .get("queue")
        .dispatch(
          legalCampaignTask,
          { versionId },
          left.nextDueAt && left.nextDueAt.getTime() > now
            ? { availableAt: left.nextDueAt }
            : {},
        );
    }
  },
});

/** The dedupe key of a campaign's pending run: one waiting run per campaign is enough. */
export const legalCampaignDedupeKey = (versionId: number) =>
  `legal-campaign:${String(versionId)}`;
