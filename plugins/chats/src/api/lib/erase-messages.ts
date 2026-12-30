import type { Context } from "hono";

import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  chats_mentions,
  chats_messages,
  chats_pins,
  chats_reactions,
} from "@/database/messages";

import type { Db } from "./viewer";

import { dropDerivedAi } from "./ai/invalidate";
import { releaseMessageFiles } from "./files";
import { bumpMutation, stampReplies } from "./write-message";

/**
 * Turns messages of one conversation into tombstones: their text, files,
 * reactions, pin and everything made from them go, their place stays. Inside
 * the transaction that decided it may; it takes the conversation's row lock.
 * Returns the ids that were not deleted before. After the commit call
 * `cancelAiRuns(conversationId, ids)`.
 */
export const eraseMessages = async (
  c: Context,
  tx: Db,
  {
    actorId,
    conversationId,
    messageIds,
  }: {
    actorId: null | number;
    conversationId: number;
    messageIds: readonly number[];
  },
): Promise<number[]> => {
  if (messageIds.length === 0) return [];
  const mutation = await bumpMutation(tx, conversationId);
  const rows = await tx
    .update(chats_messages)
    .set({
      body: null,
      context: null,
      deletedAt: new Date(),
      deletedById: actorId,
      mentionsAll: false,
      mutation,
      text: "",
    })
    .where(
      and(
        inArray(chats_messages.id, [...messageIds]),
        eq(chats_messages.conversationId, conversationId),
        isNull(chats_messages.deletedAt),
        isNull(chats_messages.system),
      ),
    )
    .returning({ id: chats_messages.id });
  const ids = rows.map(row => row.id);
  if (ids.length === 0) return [];
  await stampReplies(tx, { conversationId, ids, mutation });
  for (const table of [chats_mentions, chats_reactions, chats_pins]) {
    await tx.delete(table).where(inArray(table.messageId, ids));
  }
  await releaseMessageFiles(c, tx, ids);
  await dropDerivedAi(tx, { conversationId, messageIds: ids });

  return ids;
};
