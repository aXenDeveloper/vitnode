import type { Context } from "hono";

import { z } from "zod";

import type { QueueTaskDefinition } from "@/lib/queue";
import type { manifest } from "@/manifest";
import type { QueueDispatchOptions } from "@/models/queue";

import { buildQueueTask } from "@/builders";
import { bulkMailBatchDedupeKey } from "@/lib/bulk-mail/const";

import { runBulkMailBatch } from "../lib/batch";

const payloadSchema = z.object({
  cursorUserId: z.number().int().nonnegative(),
  mailId: z.number().int().positive(),
});

/**
 * One batch of a bulk mail. Each run queues the next one itself, so a send
 * is a chain of tasks that survives restarts. Dispatch it through
 * `dispatchBulkMailBatch`, which sets the dedupe key.
 */
export const bulkMailBatchQueueTask: QueueTaskDefinition<
  (typeof manifest)["id"],
  "bulk-mail-batch",
  typeof payloadSchema
> = buildQueueTask({
  name: "bulk-mail-batch",
  payload: payloadSchema,
  description:
    "Send the next batch of a bulk mail, then queue the batch after it.",
  // A batch renders and sends up to 200 emails one by one.
  leaseSeconds: 900,
  handler: async (c, payload) => {
    await runBulkMailBatch(c, payload, async next => {
      await dispatchBulkMailBatch(c, {
        availableAt: next.availableAt,
        cursorUserId: next.cursorUserId,
        mailId: payload.mailId,
      });
    });
  },
});

/**
 * Queues the batch that continues a mail after `cursorUserId`. A batch for
 * the same mail and cursor that is already pending or running wins, so a
 * resume racing the batch in flight never starts a second chain.
 */
export const dispatchBulkMailBatch = async (
  c: Context,
  {
    availableAt,
    cursorUserId,
    mailId,
    tx,
  }: {
    availableAt?: Date;
    cursorUserId: number;
    mailId: number;
    /** Queue only if this transaction commits. */
    tx?: QueueDispatchOptions["tx"];
  },
): Promise<void> => {
  await c.get("queue").dispatch(
    bulkMailBatchQueueTask,
    { cursorUserId, mailId },
    {
      availableAt,
      dedupeKey: bulkMailBatchDedupeKey(mailId, cursorUserId),
      tx,
    },
  );
};
