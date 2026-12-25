import type { Context } from "hono";

import { emptyRichTextDocument } from "@vitnode/api/content/rich-text";
import { QueueDeferError } from "@vitnode/api/lib/queue";
import { processQueueTasksByIds } from "@vitnode/api/modules/queue/lib/process-queue-tasks";
import { and, asc, eq, inArray, lt, lte, or, type SQL } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildQueueTask } from "@/api/builders";
import { chats_conversations } from "@/database/conversations";
import { chats_files, chats_scheduled } from "@/database/messages";

import type { ScheduledRow } from "./scheduled";
import type { Db } from "./viewer";

import { loadActor } from "./groups";
import { publishConversation } from "./publish";
import { contextOn } from "./request-context";
import { assertCanSchedule } from "./scheduled";
import { sendMessage } from "./send";
import { loadChatsSettings } from "./settings";

/** A message later than this is not sent at all: hours late it could mean something else. */
const GRACE_MS = 60 * 60 * 1000;
const RETRY_LATER_MS = 30_000;
const DUE_PER_TICK = 200;

/** Ends pending messages without sending them. Their text stays for the sender, their files go. */
const endPending = async (
  db: Db,
  status: "cancelled" | "failed",
  where: SQL | undefined,
): Promise<ScheduledRow[]> => {
  const rows = await db
    .update(chats_scheduled)
    .set({ status })
    .where(and(eq(chats_scheduled.status, "pending"), where))
    .returning();
  if (rows.length > 0) {
    await db
      .update(chats_files)
      .set({ scheduledId: null })
      .where(
        inArray(
          chats_files.scheduledId,
          rows.map(row => row.id),
        ),
      );
  }

  return rows;
};

const tellSenders = (c: Context, rows: readonly ScheduledRow[]): void => {
  for (const row of rows) {
    publishConversation(c, [row.senderId], row.conversationId);
  }
};

/** The row changed between reading and sending it. */
class ScheduledChangedError extends Error {}

/**
 * Sends one due message as if its sender pressed Send now: `sendMessage` checks
 * membership, blocks, opt-outs, restrictions, limits and files as they are at
 * this moment. The row turns `sent` in the message's own transaction, so a
 * cancel either comes first and nothing is sent, or finds it sent already.
 */
export const dispatchScheduled = async (
  c: Context,
  scheduledId: number,
): Promise<void> => {
  const db = c.get("db");
  const [row] = await db
    .select()
    .from(chats_scheduled)
    .where(eq(chats_scheduled.id, scheduledId))
    .limit(1);
  const now = Date.now();
  if (row?.status !== "pending" || row.sendAt.getTime() > now) return;

  // An edit or a new time meanwhile wins, whether this attempt sends or fails.
  const isAsRead = and(
    eq(chats_scheduled.id, row.id),
    eq(chats_scheduled.version, row.version),
  );
  const fail = async () => {
    tellSenders(c, await endPending(db, "failed", isAsRead));
  };
  const viewer = await loadActor(db, row.senderId);
  if (!viewer || row.sendAt.getTime() < now - GRACE_MS) {
    await fail();

    return;
  }

  const scoped = contextOn(c, db);
  try {
    await assertCanSchedule(scoped, {
      settings: await loadChatsSettings(db),
      viewer,
    });
    const files = await db
      .select({ id: chats_files.id })
      .from(chats_files)
      .where(eq(chats_files.scheduledId, row.id))
      .orderBy(asc(chats_files.position));
    await sendMessage(scoped, {
      conversationId: row.conversationId,
      input: {
        body: row.body,
        clientId: `scheduled:${row.id}`,
        fileIds: files.map(file => file.id),
        replyToId: row.replyToId,
      },
      inTransaction: async (tx, message) => {
        const sent = await tx
          .update(chats_scheduled)
          // The message keeps the text from here on; deleting it must leave no copy.
          .set({
            body: emptyRichTextDocument(),
            messageId: message.id,
            status: "sent",
          })
          .where(and(isAsRead, eq(chats_scheduled.status, "pending")))
          .returning({ id: chats_scheduled.id });
        if (sent.length === 0) throw new ScheduledChangedError();
      },
      isScheduled: true,
      viewer,
    });
    tellSenders(c, [row]);
  } catch (error) {
    if (error instanceof ScheduledChangedError) return;
    if (!(error instanceof HTTPException) || error.status >= 500) throw error;
    if (error.status === 429) {
      throw new QueueDeferError(
        new Date(now + RETRY_LATER_MS),
        "The sender is over a rate limit.",
      );
    }
    await fail();
  }
};

export const sendScheduledTask = buildQueueTask({
  name: "send-scheduled",
  description: "Sends one scheduled chat message",
  maxAttempts: 5,
  payload: z.object({ scheduledId: z.number().int().positive() }),
  handler: async (c, { scheduledId }) => {
    await dispatchScheduled(c, scheduledId);
  },
});

/**
 * Queues every due message and runs them right away. Rows wait in our own
 * table until then, so editing or cancelling one never has to find a job.
 */
export const dispatchDueScheduled = async (
  c: Parameters<typeof processQueueTasksByIds>[0],
): Promise<void> => {
  const db = c.get("db");
  const now = new Date();
  tellSenders(
    c,
    await endPending(
      db,
      "failed",
      lt(chats_scheduled.sendAt, new Date(now.getTime() - GRACE_MS)),
    ),
  );
  const due = await db
    .select({ id: chats_scheduled.id })
    .from(chats_scheduled)
    .where(
      and(
        eq(chats_scheduled.status, "pending"),
        lte(chats_scheduled.sendAt, now),
      ),
    )
    .orderBy(asc(chats_scheduled.sendAt))
    .limit(DUE_PER_TICK);
  const queued: number[] = [];
  for (const { id } of due) {
    const task = await c
      .get("queue")
      .dispatch(
        sendScheduledTask,
        { scheduledId: id },
        { dedupeKey: `scheduled:${id}` },
      );
    if (task.id !== null) queued.push(task.id);
  }
  await processQueueTasksByIds(c, queued);
};

/** The direct conversations of a member, or only the one with `otherId`. */
const directsOf = (db: Db, userId: number, otherId?: number) =>
  db
    .select({ id: chats_conversations.id })
    .from(chats_conversations)
    .where(
      otherId === undefined
        ? or(
            eq(chats_conversations.directLowId, userId),
            eq(chats_conversations.directHighId, userId),
          )
        : and(
            eq(chats_conversations.directLowId, Math.min(userId, otherId)),
            eq(chats_conversations.directHighId, Math.max(userId, otherId)),
          ),
    );

/**
 * Cancels what either member had scheduled for the other: after a block, or
 * (without `otherId`) after `userId` turned private messages off. Undoing
 * either never brings them back.
 */
export const cancelScheduledDirect = async (
  c: Context,
  userId: number,
  otherId?: number,
): Promise<void> => {
  const db = c.get("db");
  tellSenders(
    c,
    await endPending(
      db,
      "cancelled",
      inArray(chats_scheduled.conversationId, directsOf(db, userId, otherId)),
    ),
  );
};

/** Cancels everything a member scheduled, after a suspension or posting restriction. */
export const cancelScheduledOf = async (
  c: Context,
  senderId: number,
): Promise<void> => {
  tellSenders(
    c,
    await endPending(
      c.get("db"),
      "cancelled",
      eq(chats_scheduled.senderId, senderId),
    ),
  );
};
