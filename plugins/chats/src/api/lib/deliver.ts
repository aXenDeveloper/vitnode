import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { ChatsServerMessage } from "@/contract/live";

import { chats_conversations } from "@/database/conversations";

import type { MessageRow } from "./message-row";

import { loadMemberIds } from "./access";
import { type AlertRecipient, loadAlertRecipients } from "./alerts";
import { newEventId, publishTo, publishToGlobal } from "./publish";
import { loadRelations } from "./relations";

export { type AlertRecipient, loadAlertRecipients } from "./alerts";

export interface DeliverChange {
  /** Who caused it, when that is not the message's sender: members with a block between them hear nothing new. */
  actorId?: number;
  conversationId: number;
  /** A message that was just written; only those alert anyone. */
  isNew: boolean;
  /** Members read their loaded pages again, not only the messages that changed. */
  isReload?: boolean;
  row?: MessageRow;
}

/**
 * Tells browsers that messages of a conversation changed, after the commit.
 * Ids and the change counter only. Direct and group members get it on their own
 * connections, except those with a block between them and the actor, who hear
 * only of changes to the direct history they still share; the global
 * chat reaches the open panels plus the few members it may alert. Never throws:
 * the change is already saved, and browsers catch up over HTTP.
 */
export const deliverChange = async (
  c: Context,
  { actorId, conversationId, isNew, isReload = false, row }: DeliverChange,
): Promise<void> => {
  try {
    const db = c.get("db");
    const [conversation] = await db
      .select({
        kind: chats_conversations.kind,
        mutation: chats_conversations.mutation,
        status: chats_conversations.status,
      })
      .from(chats_conversations)
      .where(eq(chats_conversations.id, conversationId))
      .limit(1);
    if (!conversation) return;
    const { kind, mutation, status } = conversation;
    const change = {
      conversationId,
      eventId: newEventId(),
      mutation,
      type: "messages",
    } satisfies ChatsServerMessage;
    const senderId = row?.senderId ?? null;
    const alerts = new Map<number, AlertRecipient>(
      // A request is announced once, by its notification.
      isNew && row && senderId !== null && status !== "request"
        ? (await loadAlertRecipients(c, db, { kind, row })).map(item => [
            item.userId,
            item,
          ])
        : [],
    );
    const messageFor = (userId: number): ChatsServerMessage => {
      const alert = alerts.get(userId);
      if (!alert || !row || senderId === null) return change;

      return {
        ...change,
        incoming: {
          actorId: senderId,
          isMention: alert.isMention,
          kind,
          messageId: row.id,
          sentAt: row.createdAt.toISOString(),
        },
      };
    };

    if (kind === "global") {
      publishToGlobal(c, change);
      if (alerts.size > 0) publishTo(c, alerts.keys(), messageFor);

      return;
    }
    const actor = actorId ?? senderId;
    const [memberIds, relations] = await Promise.all([
      loadMemberIds(db, conversationId),
      actor === null ? null : loadRelations(db, actor),
    ]);
    const isShared = kind === "direct" && !isNew;
    const recipients = memberIds.filter(
      id => isShared || !relations?.blocked.has(id),
    );
    publishTo(c, recipients, userId => ({
      ...messageFor(userId),
      ...(isReload && { reload: true }),
    }));
  } catch (error) {
    await c
      .get("log")
      .error(
        `Chats could not announce a change in conversation ${String(conversationId)}: ${error instanceof Error ? error.name : "unknown error"}`,
      );
  }
};
