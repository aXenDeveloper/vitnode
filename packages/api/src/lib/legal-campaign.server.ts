import type { Context } from "hono";

import {
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  lte,
  min,
  or,
  sql,
} from "drizzle-orm";
import { createElement } from "react";
import { createTranslator } from "use-intl";

import type { LegalDeliveryStatus } from "@/database/legal";

import { core_users_deletions } from "@/database/account-deletions";
import {
  core_legal_email_campaigns,
  core_legal_email_deliveries,
  core_legal_versions,
} from "@/database/legal";
import { core_users } from "@/database/users";

import { getQueueBackoffDate } from "./api/get-queue-backoff-date";
import { CONFIG } from "./config";
import {
  legalComparePath,
  legalVersionPath,
  pickLegalTranslation,
} from "./legal";
import { publishPrivacyPolicyUpdated } from "./legal-notification.server";
import { sanitizeDeliveryError } from "./notifications/safe";

type Database = Omit<Context["var"]["db"], "$client">;

/** Members added to the delivery table per fan-out step. */
export const LEGAL_FANOUT_BATCH = 500;
/** Deliveries claimed per send step. */
export const LEGAL_SEND_BATCH = 50;
/** Attempts per recipient before a delivery is `failed`. */
export const LEGAL_DELIVERY_MAX_ATTEMPTS = 5;
/** How long a claimed delivery belongs to its worker before another may retry it. */
export const LEGAL_DELIVERY_LEASE_MS = 10 * 60 * 1000;

/**
 * The provider idempotency key of one delivery. The same key is sent on every
 * retry, so providers that honour keys (Resend) drop a duplicate. A campaign
 * that starts over writes new deliveries, and their keys differ. Providers
 * that ignore keys (SMTP) can send twice if a worker crashes after the provider
 * accepted the message and before the outcome was saved; the delivery row then
 * shows `attempted` until its lease ends and it is retried.
 */
export const legalDeliveryIdempotencyKey = ({
  id,
  userId,
  versionId,
}: {
  id: number;
  userId: number;
  versionId: number;
}) => `vitnode-legal-${String(versionId)}-${String(userId)}-${String(id)}`;

/**
 * Who qualifies for a campaign: every account that existed when the version
 * was announced (`id <= boundaryUserId`). Eligibility is checked again for
 * each member right before sending.
 */
export const readLegalCampaignBoundary = async (
  tx: Database,
): Promise<number> => {
  const [row] = await tx
    .select({ max: sql<null | number>`max(${core_users.id})` })
    .from(core_users);

  return row?.max ?? 0;
};

/**
 * Adds the next keyset page of members to the campaign's deliveries and, for
 * a Privacy Policy version, notifies the same members in their inbox.
 * Serialised on the campaign row; the unique `(versionId, userId)` key makes
 * a rerun of the same page harmless. Returns whether fan-out is finished.
 */
export const fanOutLegalCampaign = async (
  c: Context,
  versionId: number,
  { batchSize = LEGAL_FANOUT_BATCH }: { batchSize?: number } = {},
): Promise<{ added: number; done: boolean }> =>
  await c.get("db").transaction(async tx => {
    const [campaign] = await tx
      .select()
      .from(core_legal_email_campaigns)
      .where(eq(core_legal_email_campaigns.versionId, versionId))
      .limit(1)
      .for("update");
    if (campaign?.status !== "fanning_out") return { added: 0, done: true };

    const members = await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(
        and(
          gt(core_users.id, campaign.cursorUserId),
          lte(core_users.id, campaign.boundaryUserId),
        ),
      )
      .orderBy(asc(core_users.id))
      .limit(batchSize);
    if (members.length > 0) {
      await tx
        .insert(core_legal_email_deliveries)
        .values(members.map(member => ({ userId: member.id, versionId })))
        .onConflictDoNothing();

      // Locked so a replacement of this version either is read here or finds
      // the notification this page publishes.
      const [version] = await tx
        .select({
          effectiveAt: core_legal_versions.effectiveAt,
          id: core_legal_versions.id,
          kind: core_legal_versions.kind,
          version: core_legal_versions.version,
        })
        .from(core_legal_versions)
        .where(eq(core_legal_versions.id, versionId))
        .limit(1)
        .for("share");
      if (version?.kind === "privacy") {
        await publishPrivacyPolicyUpdated(c, tx, {
          campaignAt: campaign.createdAt,
          cursorUserId: campaign.cursorUserId,
          recipients: members.map(member => member.id),
          version,
        });
      }
    }
    const done = members.length < batchSize;
    await tx
      .update(core_legal_email_campaigns)
      .set({
        cursorUserId: members.at(-1)?.id ?? campaign.cursorUserId,
        ...(done ? { status: "sending" as const } : {}),
      })
      .where(eq(core_legal_email_campaigns.versionId, versionId));

    return { added: members.length, done };
  });

/** Why a member is skipped instead of mailed. */
export type LegalSkipReason =
  | "deleted"
  | "deletion_pending"
  | "no_email"
  | "unverified_email";

/** The member facts eligibility depends on. */
export interface LegalRecipient {
  email: string;
  emailVerified: boolean;
  hasPendingDeletion: boolean;
}

/**
 * Whether a member still qualifies for a legal notice, and why not. Pure.
 * Marketing and notification preferences never matter: legal notices are
 * mandatory transactional email.
 */
export const legalRecipientSkipReason = (
  recipient: LegalRecipient | null,
): LegalSkipReason | null => {
  if (!recipient) return "deleted";
  if (recipient.hasPendingDeletion) return "deletion_pending";
  if (!recipient.email.trim()) return "no_email";
  if (!recipient.emailVerified) return "unverified_email";

  return null;
};

type DeliveryRow = typeof core_legal_email_deliveries.$inferSelect;

/**
 * Claims due deliveries of one campaign (`FOR UPDATE SKIP LOCKED`), so
 * overlapping workers never take the same row: queued rows whose retry time
 * passed, and `attempted` rows whose lease ended.
 */
const claimDueDeliveries = async (
  db: Database,
  versionId: number,
  now: Date,
  batchSize: number,
): Promise<DeliveryRow[]> =>
  await db.transaction(async tx => {
    const due = await tx
      .select({ id: core_legal_email_deliveries.id })
      .from(core_legal_email_deliveries)
      .where(
        and(
          eq(core_legal_email_deliveries.versionId, versionId),
          or(
            eq(core_legal_email_deliveries.status, "queued"),
            eq(core_legal_email_deliveries.status, "attempted"),
          ),
          lte(core_legal_email_deliveries.nextAttemptAt, now),
        ),
      )
      .orderBy(asc(core_legal_email_deliveries.id))
      .limit(batchSize)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];

    return await tx
      .update(core_legal_email_deliveries)
      .set({
        attempts: sql`${core_legal_email_deliveries.attempts} + 1`,
        nextAttemptAt: new Date(now.getTime() + LEGAL_DELIVERY_LEASE_MS),
        status: "attempted",
        updatedAt: now,
      })
      .where(
        inArray(
          core_legal_email_deliveries.id,
          due.map(row => row.id),
        ),
      )
      .returning();
  });

const loadRecipients = async (db: Database, userIds: number[]) => {
  const [users, pending] = await Promise.all([
    db
      .select({
        email: core_users.email,
        emailVerified: core_users.emailVerified,
        id: core_users.id,
        language: core_users.language,
        name: core_users.name,
        nameCode: core_users.nameCode,
        timeZone: core_users.timeZone,
      })
      .from(core_users)
      .where(inArray(core_users.id, userIds)),
    db
      .select({ userId: core_users_deletions.userId })
      .from(core_users_deletions)
      .where(
        and(
          inArray(core_users_deletions.userId, userIds),
          eq(core_users_deletions.status, "pending"),
        ),
      ),
  ]);
  const pendingIds = new Set(pending.map(row => row.userId));

  return new Map(
    users.map(user => [
      user.id,
      { ...user, hasPendingDeletion: pendingIds.has(user.id) },
    ]),
  );
};

/** One step's outcome counts. */
export interface LegalSendStats {
  accepted: number;
  claimed: number;
  failed: number;
  retried: number;
  skipped: number;
}

/**
 * Sends one batch of a campaign: claims due deliveries, rechecks each
 * member's eligibility and current address, renders the notice from the
 * published snapshot in the member's language (else the version's frozen
 * fallback) and hands it to the transactional email adapter with a stable
 * idempotency key. Errors back off and retry until
 * {@link LEGAL_DELIVERY_MAX_ATTEMPTS}, then the delivery is `failed`.
 */
export const sendLegalCampaignBatch = async (
  c: Context,
  versionId: number,
  {
    batchSize = LEGAL_SEND_BATCH,
    now = new Date(),
  }: { batchSize?: number; now?: Date } = {},
): Promise<LegalSendStats> => {
  const db = c.get("db");
  const stats: LegalSendStats = {
    accepted: 0,
    claimed: 0,
    failed: 0,
    retried: 0,
    skipped: 0,
  };
  // Finish loading the template before claiming any recipients.
  const [[version], { default: LegalAnnouncementEmailTemplate }] =
    await Promise.all([
      db
        .select()
        .from(core_legal_versions)
        .where(eq(core_legal_versions.id, versionId))
        .limit(1),
      import("@/emails/legal-announcement"),
    ]);
  if (!version) return stats;

  const claimed = await claimDueDeliveries(db, versionId, now, batchSize);
  stats.claimed = claimed.length;
  if (claimed.length === 0) return stats;
  const recipients = await loadRecipients(
    db,
    claimed.map(row => row.userId),
  );
  const email = c.get("email");
  const i18n = c.get("i18n");

  for (const delivery of claimed) {
    const recipient = recipients.get(delivery.userId) ?? null;
    let patch: Partial<DeliveryRow> & { status: LegalDeliveryStatus };
    const skipReason = legalRecipientSkipReason(recipient);
    if (skipReason || !recipient) {
      patch = { skipReason: skipReason ?? "deleted", status: "skipped" };
      stats.skipped += 1;
    } else {
      try {
        const locale = i18n.resolveSupportedLocale(recipient.language);
        const picked = pickLegalTranslation(
          version.translations,
          locale,
          version.defaultLanguageCode,
        );
        if (!picked) throw new Error("The version has no translations.");
        const built = await email.build({
          content: props =>
            createElement(LegalAnnouncementEmailTemplate, {
              ...props,
              changesUrl:
                version.version > 1
                  ? new URL(
                      legalComparePath(version.kind, version.version),
                      CONFIG.web,
                    ).href
                  : null,
              documentUrl: new URL(
                legalVersionPath(version.kind, version.version),
                CONFIG.web,
              ).href,
              effectiveAt: version.effectiveAt,
              isEffective: version.effectiveAt.getTime() <= now.getTime(),
              kind: version.kind,
              requiresAcceptance:
                version.kind === "terms" && version.action === "require",
              summary: picked.translation.summary,
              timeZone: recipient.timeZone,
              title: picked.translation.title,
              version: version.version,
            }),
          subject: ({ i18n: messages }) =>
            createTranslator(messages)(
              version.kind === "terms"
                ? "core.legal.email.subject_terms"
                : "core.legal.email.subject_privacy",
            ),
          user: {
            email: recipient.email,
            id: recipient.id,
            language: recipient.language,
            name: recipient.name,
            nameCode: recipient.nameCode,
          },
        });
        const sent = await email.deliver(built, {
          idempotencyKey: legalDeliveryIdempotencyKey(delivery),
        });
        patch = {
          lastError: null,
          providerMessageId: sent.id ?? null,
          status: "accepted",
        };
        stats.accepted += 1;
      } catch (error) {
        const lastError = sanitizeDeliveryError(error);
        const exhausted = delivery.attempts >= LEGAL_DELIVERY_MAX_ATTEMPTS;
        patch = exhausted
          ? { lastError, status: "failed" }
          : {
              lastError,
              nextAttemptAt: getQueueBackoffDate(delivery.attempts, now),
              status: "queued",
            };
        stats[exhausted ? "failed" : "retried"] += 1;
      }
    }

    // Fenced on the claim: a row another worker reclaimed after the lease
    // ended keeps that worker's outcome.
    await db
      .update(core_legal_email_deliveries)
      .set({ ...patch, updatedAt: new Date() })
      .where(
        and(
          eq(core_legal_email_deliveries.id, delivery.id),
          eq(core_legal_email_deliveries.status, "attempted"),
          eq(core_legal_email_deliveries.attempts, delivery.attempts),
        ),
      );
  }

  return stats;
};

/**
 * What is left of a campaign: whether fan-out finished, how many deliveries
 * are still open, and when the next one is due. Marks a finished campaign
 * `done`.
 */
export const settleLegalCampaign = async (
  db: Database,
  versionId: number,
): Promise<{ nextDueAt: Date | null; open: number; status: null | string }> => {
  const [campaign] = await db
    .select({ status: core_legal_email_campaigns.status })
    .from(core_legal_email_campaigns)
    .where(eq(core_legal_email_campaigns.versionId, versionId))
    .limit(1);
  if (!campaign) return { nextDueAt: null, open: 0, status: null };

  const [open] = await db
    .select({
      nextDueAt: min(core_legal_email_deliveries.nextAttemptAt),
      value: count(),
    })
    .from(core_legal_email_deliveries)
    .where(
      and(
        eq(core_legal_email_deliveries.versionId, versionId),
        or(
          eq(core_legal_email_deliveries.status, "queued"),
          eq(core_legal_email_deliveries.status, "attempted"),
        ),
      ),
    );
  const openCount = open?.value ?? 0;
  if (campaign.status === "sending" && openCount === 0) {
    await db
      .update(core_legal_email_campaigns)
      .set({ completedAt: new Date(), status: "done" })
      .where(
        and(
          eq(core_legal_email_campaigns.versionId, versionId),
          eq(core_legal_email_campaigns.status, "sending"),
        ),
      );

    return { nextDueAt: null, open: 0, status: "done" };
  }

  return {
    nextDueAt: open?.nextDueAt ?? null,
    open: openCount,
    status: campaign.status,
  };
};

/** Counts of deliveries per status, for the AdminCP. */
export type LegalDeliveryCounts = Record<LegalDeliveryStatus, number>;

export const emptyLegalDeliveryCounts = (): LegalDeliveryCounts => ({
  accepted: 0,
  attempted: 0,
  failed: 0,
  queued: 0,
  skipped: 0,
});
