import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import type { BulkMailStatus } from "@/lib/bulk-mail/const";

import { core_bulk_mails } from "@/database/bulk-mail";
import {
  bulkMailCancelledEvent,
  bulkMailStartedEvent,
} from "@/events/bulk-mail";
import { countBulkMailAudience } from "@/lib/bulk-mail/audience";

import { dispatchBulkMailBatch } from "../tasks/batch.task";

export type BulkMailRow = typeof core_bulk_mails.$inferSelect;

export const findBulkMail = async (
  c: Context,
  id: number,
): Promise<BulkMailRow | undefined> => {
  const [row] = await c
    .get("db")
    .select()
    .from(core_bulk_mails)
    .where(eq(core_bulk_mails.id, id))
    .limit(1);

  return row;
};

/**
 * Starts sending a mail that is in one of the `from` statuses: freezes the
 * recipient count, switches it to `sending` and queues the first batch in
 * the same transaction. Emits `bulk_mail.started`.
 *
 * @returns The started mail, or `null` when it is gone or another request
 * started or changed it first.
 */
export const startBulkMail = async (
  c: Context,
  id: number,
  from: readonly BulkMailStatus[],
): Promise<BulkMailRow | null> => {
  const mail = await findBulkMail(c, id);
  if (!mail || !from.includes(mail.status)) return null;

  const totalRecipients = await countBulkMailAudience(c, mail);
  const started = await c.get("db").transaction(async tx => {
    const [row] = await tx
      .update(core_bulk_mails)
      .set({
        cursorUserId: 0,
        failedCount: 0,
        sentCount: 0,
        startedAt: new Date(),
        status: "sending",
        totalRecipients,
      })
      .where(
        and(
          eq(core_bulk_mails.id, id),
          inArray(core_bulk_mails.status, [...from]),
        ),
      )
      .returning();
    if (!row) return null;

    await dispatchBulkMailBatch(c, { cursorUserId: 0, mailId: id, tx });

    return row;
  });
  if (!started) return null;

  await c.get("events").emit(bulkMailStartedEvent, {
    kind: started.kind,
    mailId: started.id,
    totalRecipients,
  });

  return started;
};

/** Stops a sending mail after the batch in flight. `null` when it was not sending. */
export const pauseBulkMail = async (
  c: Context,
  id: number,
): Promise<BulkMailRow | null> => {
  const [row] = await c
    .get("db")
    .update(core_bulk_mails)
    .set({ status: "paused" })
    .where(
      and(eq(core_bulk_mails.id, id), eq(core_bulk_mails.status, "sending")),
    )
    .returning();

  return row ?? null;
};

/** Continues a paused mail at its cursor. `null` when it was not paused. */
export const resumeBulkMail = async (
  c: Context,
  id: number,
): Promise<BulkMailRow | null> =>
  await c.get("db").transaction(async tx => {
    const [row] = await tx
      .update(core_bulk_mails)
      .set({ status: "sending" })
      .where(
        and(eq(core_bulk_mails.id, id), eq(core_bulk_mails.status, "paused")),
      )
      .returning();
    if (!row) return null;

    await dispatchBulkMailBatch(c, {
      cursorUserId: row.cursorUserId,
      mailId: id,
      tx,
    });

    return row;
  });

/**
 * Cancels a scheduled, sending or paused mail for good. Copies already
 * handed to the provider stay sent. Emits `bulk_mail.cancelled`.
 */
export const cancelBulkMail = async (
  c: Context,
  id: number,
): Promise<BulkMailRow | null> => {
  const [row] = await c
    .get("db")
    .update(core_bulk_mails)
    .set({ completedAt: new Date(), status: "cancelled" })
    .where(
      and(
        eq(core_bulk_mails.id, id),
        inArray(core_bulk_mails.status, ["scheduled", "sending", "paused"]),
      ),
    )
    .returning();
  if (!row) return null;

  await c.get("events").emit(bulkMailCancelledEvent, {
    failedCount: row.failedCount,
    kind: row.kind,
    mailId: row.id,
    sentCount: row.sentCount,
  });

  return row;
};
