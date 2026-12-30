import type { Context } from "hono";

import {
  chatsConversationCreatedEvent,
  chatsRequestAcceptedEvent,
} from "@/api/event-definitions";

import type { DirectOutcome } from "./direct";

import { cancelAiRuns } from "./ai/invalidate";
import { chatsRequestNotification } from "./notification-types";
import { newEventId, publishAccount, publishConversation } from "./publish";

/** Takes a request out of its recipient's notifications: it was answered, withdrawn or ran out. */
export const clearRequestNotification = async (
  c: Context,
  conversationId: number,
): Promise<void> => {
  await c.get("notifications").remove({
    subject: { id: conversationId, type: "chats.conversation" },
    type: chatsRequestNotification.id,
  });
};

/** After the commit of {@link DirectOutcome}: both sides' browsers, one notification, and the events. */
export const announceDirect = async (
  c: Context,
  viewerId: number,
  { change, conversationId, peerId, wasAccepted }: DirectOutcome,
): Promise<void> => {
  if (change === "none") return;
  cancelAiRuns(conversationId);
  publishConversation(c, [viewerId, peerId], conversationId);
  publishAccount(c, [viewerId, peerId]);
  const events = c.get("events");
  if (wasAccepted) {
    await clearRequestNotification(c, conversationId);
    await events.emit(chatsRequestAcceptedEvent, {
      acceptedById: viewerId,
      conversationId,
    });
  }
  if (change === "started" || change === "requested") {
    await events.emit(chatsConversationCreatedEvent, {
      conversationId,
      isRequest: change === "requested",
      kind: "direct",
      startedById: viewerId,
    });
  }
  if (change !== "requested") return;
  await c.get("notifications").publish({
    actorId: viewerId,
    data: { conversationId },
    // This runs once per committed change; a request sent again is a new one.
    idempotencyKey: `chats:request:${String(conversationId)}:${newEventId()}`,
    recipients: [peerId],
    subject: { id: conversationId, type: "chats.conversation" },
    type: chatsRequestNotification,
  });
};

/** After a request was turned down or taken back, or a conversation closed: tells only `userIds`. */
export const announceEnded = async (
  c: Context,
  userIds: readonly number[],
  conversationId: number,
): Promise<void> => {
  cancelAiRuns(conversationId);
  await clearRequestNotification(c, conversationId);
  publishConversation(c, userIds, conversationId);
  publishAccount(c, userIds);
};
