import { and, eq, inArray, lt, sql } from "drizzle-orm";

import { chats_summaries, chats_translations } from "@/database/ai";
import { chats_conversations, chats_members } from "@/database/conversations";

import type { Db } from "../viewer";

export { cancelAiRuns } from "./runs";

/**
 * Deletes what AI made from a conversation, inside the transaction that changes
 * it. With `messageIds` only what was made from those messages: use it for an
 * edit or a removal. Without them everything: use it when members join, leave
 * or are removed.
 *
 * Stored results are checked again on every read, so this frees rows early
 * rather than being the only guard. After the commit call
 * `cancelAiRuns(conversationId, messageIds)` with the same arguments, to stop
 * provider calls that are still open.
 *
 * @example
 * ```ts
 * await db.transaction(async tx => {
 *   await editMessage(tx);
 *   await dropDerivedAi(tx, { conversationId, messageIds: [messageId] });
 * });
 * cancelAiRuns(conversationId, [messageId]);
 * ```
 */
export const dropDerivedAi = async (
  tx: Db,
  {
    conversationId,
    messageIds,
  }: { conversationId: number; messageIds?: readonly number[] },
): Promise<void> => {
  if (messageIds?.length === 0) return;
  await tx
    .delete(chats_translations)
    .where(
      and(
        eq(chats_translations.conversationId, conversationId),
        messageIds && inArray(chats_translations.messageId, [...messageIds]),
      ),
    );
  await tx.delete(chats_summaries).where(
    and(
      eq(chats_summaries.conversationId, conversationId),
      messageIds &&
        sql`${chats_summaries.sources} ?| array[${sql.join(
          messageIds.map(id => sql`${String(id)}`),
          sql`, `,
        )}]::text[]`,
    ),
  );
};

/**
 * For a member who changed `aiPrivate` or `aiGlobal`, or whose account goes:
 * drops what AI made in the private conversations they are in, and all their own
 * summaries. Returns the conversations to call {@link cancelAiRuns} for after
 * the commit. Translations of the global chat stay: they rest on the consent of
 * whoever reads them, which is checked on every read.
 */
export const dropMemberAi = async (
  tx: Db,
  userId: number,
): Promise<number[]> => {
  const rows = await tx
    .select({ id: chats_conversations.id, kind: chats_conversations.kind })
    .from(chats_members)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_members.conversationId),
    )
    .where(
      and(eq(chats_members.userId, userId), eq(chats_members.state, "active")),
    );
  await tx.delete(chats_summaries).where(eq(chats_summaries.userId, userId));
  const ids = rows.filter(row => row.kind !== "global").map(row => row.id);
  if (ids.length > 0) {
    await tx
      .delete(chats_translations)
      .where(inArray(chats_translations.conversationId, ids));
    await tx
      .delete(chats_summaries)
      .where(inArray(chats_summaries.conversationId, ids));
  }

  return ids;
};

/**
 * Deletes up to `limit` expired rows of each kind and returns how many went.
 * For a periodic cleanup job; expired rows are never read.
 */
export const purgeExpiredAi = async (
  db: Db,
  { limit = 1000, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<number> => {
  let total = 0;
  for (const table of [chats_translations, chats_summaries]) {
    const expired = db
      .select({ id: table.id })
      .from(table)
      .where(lt(table.expiresAt, now))
      .limit(limit);
    const gone = await db
      .delete(table)
      .where(inArray(table.id, expired))
      .returning({ id: table.id });
    total += gone.length;
  }

  return total;
};
