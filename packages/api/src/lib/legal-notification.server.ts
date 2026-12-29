import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { core_legal_email_campaigns } from "@/database/legal";
import { core_notification_events } from "@/database/notifications";

import { legalComparePath, legalVersionPath } from "./legal";
import { buildNotificationType } from "./notifications/registry";

type Database = Omit<Context["var"]["db"], "$client">;

const privacyPolicyUpdatedSchema = z.object({
  /**
   * When the campaign that sent it was written. Announcing a replacement to
   * members again starts a new campaign, which retires the older notification.
   */
  campaignAt: z.string(),
  effectiveAt: z.string(),
  version: z.number().int(),
  versionId: z.number().int(),
});

/**
 * Sent to every member who joined before a Privacy Policy version was
 * announced. Informational: reading it is not consent. It has no email of its
 * own, because the announcement campaign already mails the same members.
 */
export const privacyPolicyUpdatedNotification = buildNotificationType({
  id: "core.privacy_policy_updated",
  icon: "file-text",
  version: 1,
  schema: privacyPolicyUpdatedSchema,
  category: "account",
  label: "core.notifications.types.privacy_policy_updated.label",
  description: "core.notifications.types.privacy_policy_updated.description",
  defaults: { email: "none", inApp: true },
  mandatory: true,
  subjectType: "core.legal_campaign",
  access: async ({ c, data, userIds }) => {
    const [campaign] = await c
      .get("db")
      .select({ createdAt: core_legal_email_campaigns.createdAt })
      .from(core_legal_email_campaigns)
      .where(eq(core_legal_email_campaigns.versionId, data.versionId))
      .limit(1);

    return campaign?.createdAt.toISOString() === data.campaignAt ? userIds : [];
  },
  present: ({ data, locale, t }) => {
    const effectiveAt = new Date(data.effectiveAt);
    const key = "core.notifications.types.privacy_policy_updated";

    return {
      body: t(
        effectiveAt.getTime() <= Date.now()
          ? `${key}.body_effective`
          : `${key}.body_upcoming`,
        {
          date: new Intl.DateTimeFormat(locale, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "UTC",
          }).format(effectiveAt),
          version: data.version,
        },
      ),
      target:
        data.version > 1
          ? legalComparePath("privacy", data.version)
          : legalVersionPath("privacy", data.version),
      title: t(data.version > 1 ? `${key}.title` : `${key}.title_first`),
    };
  },
});

interface AnnouncedVersion {
  effectiveAt: Date;
  id: number;
  version: number;
}

const campaignSubject = (versionId: number, campaignAt: Date) => ({
  id: `${String(versionId)}:${String(campaignAt.getTime())}`,
  type: "core.legal_campaign",
});

const notificationData = (version: AnnouncedVersion, campaignAt: Date) => ({
  campaignAt: campaignAt.toISOString(),
  effectiveAt: version.effectiveAt.toISOString(),
  version: version.version,
  versionId: version.id,
});

/**
 * Notifies one fan-out page of a Privacy Policy campaign, in the transaction
 * that moves its cursor. `cursorUserId` is where the page starts, so a rerun
 * of the same page is dropped as a duplicate. Server-only.
 */
export const publishPrivacyPolicyUpdated = async (
  c: Context,
  tx: Database,
  {
    campaignAt,
    cursorUserId,
    recipients,
    version,
  }: {
    campaignAt: Date;
    cursorUserId: number;
    recipients: number[];
    version: AnnouncedVersion;
  },
): Promise<void> => {
  const subject = campaignSubject(version.id, campaignAt);
  await c.get("notifications").publish({
    actorId: null,
    data: notificationData(version, campaignAt),
    idempotencyKey: `privacy-policy-updated:${subject.id}:${String(cursorUserId)}`,
    recipients,
    subject,
    tx,
    type: privacyPolicyUpdatedNotification,
  });
};

/**
 * Brings notifications already sent about an upcoming Privacy Policy version
 * up to date after it was replaced without telling members again, so they
 * never show the old effective date. Call it after the version row is
 * updated: fan-out holds a lock on that row, so no page is missed. Server-only.
 */
export const refreshPrivacyPolicyUpdated = async (
  tx: Database,
  version: AnnouncedVersion,
): Promise<void> => {
  const [campaign] = await tx
    .select({ createdAt: core_legal_email_campaigns.createdAt })
    .from(core_legal_email_campaigns)
    .where(eq(core_legal_email_campaigns.versionId, version.id))
    .limit(1);
  if (!campaign) return;

  const subject = campaignSubject(version.id, campaign.createdAt);
  await tx
    .update(core_notification_events)
    .set({ data: notificationData(version, campaign.createdAt) })
    .where(
      and(
        eq(core_notification_events.type, privacyPolicyUpdatedNotification.id),
        eq(core_notification_events.subjectType, subject.type),
        eq(core_notification_events.subjectId, subject.id),
      ),
    );
};
