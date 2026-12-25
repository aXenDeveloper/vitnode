import type { Context } from "hono";

import { and, desc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { chats_conversations, chats_members } from "@/database/conversations";

import { clearRequestNotification } from "./direct-announce";
import {
  newEventId,
  publishAccount,
  publishConversation,
  publishTo,
} from "./publish";

/** Conversations two members share that open windows are told about. */
const MAX_SHARED = 200;

/**
 * Ends a request still waiting between two members, as if it had run out. Its
 * notification goes too, so the recipient is not asked about someone they
 * blocked.
 */
export const endPendingRequest = async (
  c: Context,
  first: number,
  second: number,
): Promise<void> => {
  const now = new Date();
  const [row] = await c
    .get("db")
    .update(chats_conversations)
    .set({ requestExpiresAt: now })
    .where(
      and(
        eq(chats_conversations.kind, "direct"),
        eq(chats_conversations.directLowId, Math.min(first, second)),
        eq(chats_conversations.directHighId, Math.max(first, second)),
        eq(chats_conversations.status, "request"),
      ),
    )
    .returning({ id: chats_conversations.id });
  if (row) await clearRequestNotification(c, row.id);
};

/**
 * Makes the open windows of `userIds` read what `first` and `second` share
 * again: a composer closes at once and messages of a blocked member go. The
 * events are the same for both and say neither who acted nor that it was a
 * block.
 */
export const refreshShared = async (
  c: Context,
  [first, second]: readonly [number, number],
  userIds: readonly number[],
): Promise<void> => {
  const other = alias(chats_members, "other");
  const rows = await c
    .get("db")
    .select({
      id: chats_conversations.id,
      mutation: chats_conversations.mutation,
    })
    .from(chats_conversations)
    .innerJoin(
      chats_members,
      and(
        eq(chats_members.conversationId, chats_conversations.id),
        eq(chats_members.userId, first),
        eq(chats_members.state, "active"),
      ),
    )
    .innerJoin(
      other,
      and(
        eq(other.conversationId, chats_conversations.id),
        eq(other.userId, second),
        eq(other.state, "active"),
      ),
    )
    .where(isNull(chats_conversations.deletedAt))
    .orderBy(desc(chats_conversations.lastMessageAt))
    .limit(MAX_SHARED);
  for (const { id, mutation } of rows) {
    publishConversation(c, userIds, id);
    publishTo(c, userIds, {
      conversationId: id,
      eventId: newEventId(),
      mutation,
      type: "messages",
    });
  }
  publishAccount(c, userIds);
};
