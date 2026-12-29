import type { Context } from "hono";

import { QueueDeferError } from "@vitnode/api/lib/queue";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";

import { buildQueueTask } from "@/api/builders";
import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";
import { chats_files, chats_messages } from "@/database/messages";

import { queueFileDrop } from "./files-cleanup";
import { isCountedInvite } from "./limits";

const BATCH = 500;
/** How long one run may take before it hands the rest to the next. */
const BUDGET_MS = 30_000;

const purgeFiles = async (
  c: Context,
  conversationId: number,
): Promise<number> =>
  await c.get("db").transaction(async tx => {
    const gone = await tx
      .delete(chats_files)
      .where(
        inArray(
          chats_files.id,
          tx
            .select({ id: chats_files.id })
            .from(chats_files)
            .where(eq(chats_files.conversationId, conversationId))
            .limit(BATCH),
        ),
      )
      .returning({ fileId: chats_files.fileId });
    await queueFileDrop(
      c,
      tx,
      gone.map(row => row.fileId),
    );

    return gone.length;
  });

const purgeMessages = async (
  c: Context,
  conversationId: number,
): Promise<number> => {
  const db = c.get("db");
  const gone = await db
    .delete(chats_messages)
    .where(
      inArray(
        chats_messages.id,
        db
          .select({ id: chats_messages.id })
          .from(chats_messages)
          .where(eq(chats_messages.conversationId, conversationId))
          .limit(BATCH),
      ),
    )
    .returning({ id: chats_messages.id });

  return gone.length;
};

/**
 * Empties and removes a deleted conversation in small steps, files first. Safe
 * to run again: it goes on where it stopped. `false` when time ran out. A group
 * with invitations from the last day stays as a bare row, so deleting it does
 * not give them back; the hourly cleanup removes that row later.
 */
export const purgeConversation = async (
  c: Context,
  conversationId: number,
): Promise<boolean> => {
  const db = c.get("db");
  const [conversation] = await db
    .select({ avatarFileId: chats_conversations.avatarFileId })
    .from(chats_conversations)
    .where(
      and(
        eq(chats_conversations.id, conversationId),
        isNotNull(chats_conversations.deletedAt),
      ),
    )
    .limit(1);
  if (!conversation) return true;

  const until = Date.now() + BUDGET_MS;
  for (const step of [purgeFiles, purgeMessages]) {
    while ((await step(c, conversationId)) === BATCH) {
      if (Date.now() > until) return false;
    }
  }
  await db.transaction(async tx => {
    const [counted] = await tx
      .select({ id: chats_invites.id })
      .from(chats_invites)
      .where(
        and(
          eq(chats_invites.conversationId, conversationId),
          isCountedInvite(),
        ),
      )
      .limit(1);
    const isThis = eq(chats_conversations.id, conversationId);
    if (counted) {
      await tx
        .delete(chats_members)
        .where(eq(chats_members.conversationId, conversationId));
      await tx
        .update(chats_conversations)
        .set({ avatarFileId: null, description: null, name: null })
        .where(isThis);
    } else {
      await tx.delete(chats_conversations).where(isThis);
    }
    await queueFileDrop(c, tx, [conversation.avatarFileId]);
  });

  return true;
};

export const purgeConversationTask = buildQueueTask({
  name: "purge-conversation",
  description: "Removes a deleted group with its messages and files",
  maxAttempts: 5,
  payload: z.object({ conversationId: z.number().int().positive() }),
  handler: async (c, { conversationId }) => {
    if (!(await purgeConversation(c, conversationId))) {
      throw new QueueDeferError(new Date(), "More of the group is left.");
    }
  },
});
