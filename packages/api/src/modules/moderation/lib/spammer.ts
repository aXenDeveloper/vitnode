import type { Context } from "hono";

import { and, asc, eq, isNull, like } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { ModeratorContext } from "@/lib/moderation/access";

import {
  ContentSubmissionDecisionError,
  decideContentSubmission,
} from "@/content/approvals/server/decide";
import {
  canReviewSubmission,
  reviewableContentTypes,
} from "@/content/approvals/server/queue";
import { core_content_submissions } from "@/database/content-submissions";
import { core_users } from "@/database/users";
import { core_moderation_sanctions as sanctions } from "@/database/warnings";
import { moderationSanctionAppliedEvent } from "@/events/moderation";
import { spammerMarkedEvent } from "@/events/spam";
import { insertAccountSanction } from "@/lib/moderation/sanctions/write";
import { WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { recordWarningAudit } from "@/lib/moderation/warnings/audit";
import { forgetSuspension } from "@/lib/moderation/warnings/suspension";
import { accountSuspendedNotification } from "@/lib/notifications/core-types";

import { spamHideContentQueueTask } from "../tasks/spam-hide-content.task";
import { reportError } from "./reports";
import { countSpammerContent, hasHidableContent } from "./spammer-content";

/** Pending submissions of a spammer rejected in one request, at most. */
const MAX_REJECTED_SUBMISSIONS = 100;

export interface MarkSpammerInput {
  /** Queue every published record of the member for hiding. */
  hideContent: boolean;
  rejectPending?: boolean;
  staffNote?: string;
  userId: number;
}

export interface MarkSpammerResult {
  /** Records queued for hiding. */
  hiddenCount: number;
  /** Pending submissions of the member rejected as spam. */
  rejectedCount: number;
  sanctionId: number;
}

/** Rejects the member's pending submissions the moderator may review. */
const rejectPendingSubmissions = async (
  c: Context,
  moderator: ModeratorContext,
  userId: number,
): Promise<number> => {
  const pending = await c
    .get("db")
    .select({
      containerId: core_content_submissions.containerId,
      contentTypeId: core_content_submissions.contentTypeId,
      id: core_content_submissions.id,
      pluginId: core_content_submissions.pluginId,
    })
    .from(core_content_submissions)
    .where(
      and(
        eq(core_content_submissions.authorId, userId),
        eq(core_content_submissions.status, "pending"),
      ),
    )
    .orderBy(asc(core_content_submissions.id))
    .limit(MAX_REJECTED_SUBMISSIONS);
  if (pending.length === 0) return 0;

  const types = await reviewableContentTypes(c, moderator.set);
  let rejected = 0;
  for (const row of pending) {
    if (!canReviewSubmission(types, row)) continue;
    try {
      // Sequential: each decision locks the submission and its record.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await decideContentSubmission(c, {
        decision: "reject",
        id: row.id,
        reason: null,
        reviewerId: moderator.user.id,
      });
      rejected += 1;
    } catch (error) {
      // Decided by someone else meanwhile, or the record is gone.
      if (!(error instanceof ContentSubmissionDecisionError)) throw error;
    }
  }

  return rejected;
};

/**
 * Marks a member as a spammer: an indefinite manual suspension, their pending
 * submissions rejected, and every published record of theirs queued for hiding
 * (reversible: each can be unhidden).
 * Needs `warnings.can_manage_sanctions`; staff and the moderator themselves
 * are refused. Server-only.
 *
 * @throws `403` without the permission or for a protected member, `404` for an
 * unknown member.
 */
export const markAsSpammer = async (
  c: Context,
  moderator: ModeratorContext,
  { hideContent, rejectPending = true, staffNote, userId }: MarkSpammerInput,
): Promise<MarkSpammerResult> => {
  if (
    !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.manageSanctions)
  ) {
    throw reportError(403, { error: "forbidden" });
  }
  const db = c.get("db");
  const [user] = await db
    .select({
      id: core_users.id,
      name: core_users.name,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) throw reportError(404, { error: "not_found" });
  const refusal = await warningTargetRefusal(c, moderator, user);
  if (refusal) throw reportError(403, { error: refusal });

  const hiddenCount = hideContent ? await countSpammerContent(c, userId) : 0;
  const sanctionId = await db.transaction(async tx => {
    // Serialize concurrent moderator confirmations on the same account.
    await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .for("update");
    const [marked] = await tx
      .select({ id: sanctions.id })
      .from(sanctions)
      .where(
        and(
          eq(sanctions.userId, userId),
          eq(sanctions.type, "suspension"),
          isNull(sanctions.revokedAt),
          isNull(sanctions.endsAt),
          like(sanctions.idempotencyKey, "spam:%"),
        ),
      )
      .limit(1);
    if (marked) throw reportError(409, { error: "already_marked" });
    const row = await insertAccountSanction(tx, {
      actor: { type: "staff", userId: moderator.user.id },
      endsAt: null,
      idempotencyKey: "spam:" + randomUUID(),
      reason: staffNote?.trim() ?? null,
      type: "suspension",
      userId,
    });
    await recordWarningAudit(c, tx, {
      action: "sanction.applied",
      metadata: {
        endsAt: null,
        hiddenCount,
        sanctionId: row.id,
        source: "manual",
        spammer: true,
        rejectPending,
      },
      user: { id: user.id, name: user.name },
    });
    await c.get("notifications").publish({
      actorId: null,
      data: { endsAt: null, sanctionId: row.id },
      idempotencyKey: `sanction:${row.id}`,
      recipients: [userId],
      tx,
      type: accountSuspendedNotification,
    });
    // Not `hiddenCount`: it leaves out what the member hid themselves, and
    // what they publish before the suspension commits.
    if (hideContent && hasHidableContent(c, userId)) {
      await c
        .get("queue")
        .dispatch(
          spamHideContentQueueTask,
          { actorUserId: moderator.user.id, userId, sanctionId: row.id },
          { dedupeKey: `spam-hide:${row.id}:${userId}`, tx },
        );
    }

    return row.id;
  });

  forgetSuspension(c, userId, { disconnect: true });
  const rejectedCount = rejectPending
    ? await rejectPendingSubmissions(c, moderator, userId)
    : 0;

  const events = c.get("events");
  await events.emit(moderationSanctionAppliedEvent, {
    endsAt: null,
    sanctionId,
    source: "manual",
    thresholdId: null,
    type: "suspension",
    userId,
    warningId: null,
  });
  await events.emit(spammerMarkedEvent, {
    hiddenCount,
    markedById: moderator.user.id,
    sanctionId,
    userId,
  });

  return { hiddenCount, rejectedCount, sanctionId };
};
