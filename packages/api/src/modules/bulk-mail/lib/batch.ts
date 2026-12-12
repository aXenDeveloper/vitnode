import type { Context } from "hono";

import { and, eq, inArray, sql } from "drizzle-orm";

import { core_bulk_mail_failures, core_bulk_mails } from "@/database/bulk-mail";
import { bulkMailCompletedEvent } from "@/events/bulk-mail";
import { selectBulkMailRecipients } from "@/lib/bulk-mail/audience";
import {
  BULK_MAIL_LIMITS,
  bulkMailIdempotencyKey,
} from "@/lib/bulk-mail/const";
import { buildBulkMailEmail } from "@/lib/bulk-mail/render";
import { sanitizeDeliveryError } from "@/lib/notifications/safe";

/** How many recipients one batch takes, and how long until the next one. */
export const bulkMailBatchPlan = (
  perMinute: number | undefined,
): { intervalMs: number; size: number } => {
  const rate =
    perMinute !== undefined &&
    Number.isSafeInteger(perMinute) &&
    perMinute > 0 &&
    perMinute <= BULK_MAIL_LIMITS.maxPerMinute
      ? perMinute
      : BULK_MAIL_LIMITS.defaultPerMinute;
  const size = Math.min(BULK_MAIL_LIMITS.batchSize, rate);

  return { intervalMs: Math.ceil((size / rate) * 60_000), size };
};

const ERROR_MAX_LENGTH = 255;

/**
 * Sends one batch of a mail: the next recipients after the stored cursor,
 * each through `EmailModel` with the idempotency key `bulk:<mailId>:<userId>`.
 * The cursor and the counters move together after the batch, so a batch
 * that crashed half way runs again from the same place and the provider
 * drops the copies it already accepted.
 *
 * Runs only while the mail is `sending` and its cursor is still the one the
 * task was queued for - a stale task from before a pause and resume ends
 * without sending. Calls `dispatchNext` when more recipients may follow.
 */
export const runBulkMailBatch = async (
  c: Context,
  { cursorUserId, mailId }: { cursorUserId: number; mailId: number },
  dispatchNext: (args: {
    availableAt: Date;
    cursorUserId: number;
  }) => Promise<void>,
): Promise<void> => {
  const db = c.get("db");
  const [mail] = await db
    .select()
    .from(core_bulk_mails)
    .where(eq(core_bulk_mails.id, mailId))
    .limit(1);
  if (mail?.status !== "sending" || mail.cursorUserId !== cursorUserId) {
    return;
  }

  const plan = bulkMailBatchPlan(c.get("core").email?.bulkMail?.perMinute);
  const recipients = await selectBulkMailRecipients(c, mail, {
    afterUserId: mail.cursorUserId,
    limit: plan.size,
  });

  const emailModel = c.get("email");
  const failures: { error: string; mailId: number; userId: number }[] = [];
  let sent = 0;
  for (const recipient of recipients) {
    try {
      const built = await buildBulkMailEmail(c, {
        mail,
        mode: "send",
        recipient,
      });
      await emailModel.deliver(built, {
        idempotencyKey: bulkMailIdempotencyKey(mail.id, recipient.id),
      });
      sent += 1;
    } catch (error) {
      failures.push({
        error: sanitizeDeliveryError(error).slice(0, ERROR_MAX_LENGTH) || "-",
        mailId: mail.id,
        userId: recipient.id,
      });
    }
  }

  if (failures.length > 0) {
    await db
      .insert(core_bulk_mail_failures)
      .values(failures)
      .onConflictDoNothing();
  }

  const lastUserId = recipients.at(-1)?.id ?? mail.cursorUserId;
  const [moved] = await db
    .update(core_bulk_mails)
    .set({
      cursorUserId: lastUserId,
      failedCount: sql`${core_bulk_mails.failedCount} + ${failures.length}`,
      sentCount: sql`${core_bulk_mails.sentCount} + ${sent}`,
    })
    .where(
      and(
        eq(core_bulk_mails.id, mail.id),
        eq(core_bulk_mails.cursorUserId, mail.cursorUserId),
      ),
    )
    .returning({
      failedCount: core_bulk_mails.failedCount,
      sentCount: core_bulk_mails.sentCount,
      status: core_bulk_mails.status,
    });
  if (!moved) return;

  if (recipients.length < plan.size) {
    // Everyone was reached: a mail paused during its last batch is done too.
    const [completed] = await db
      .update(core_bulk_mails)
      .set({ completedAt: new Date(), status: "sent" })
      .where(
        and(
          eq(core_bulk_mails.id, mail.id),
          inArray(core_bulk_mails.status, ["sending", "paused"]),
        ),
      )
      .returning({ id: core_bulk_mails.id });
    if (completed) {
      await c.get("events").emit(bulkMailCompletedEvent, {
        failedCount: moved.failedCount,
        kind: mail.kind,
        mailId: mail.id,
        sentCount: moved.sentCount,
      });
    }

    return;
  }

  if (moved.status === "sending") {
    await dispatchNext({
      availableAt: new Date(Date.now() + plan.intervalMs),
      cursorUserId: lastUserId,
    });
  }
};
