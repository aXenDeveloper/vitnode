import type { Context } from "hono";

import type { ChatsServerMessage } from "@/contract/live";

import { chatsChannel, GLOBAL_ROOM } from "@/contract/live";

export const newEventId = (): string => crypto.randomUUID();

/**
 * Pushes to browsers after the change is committed. Best effort: a browser that
 * missed one catches up over HTTP when it reconnects. Nothing here carries
 * message text, and the caller passes only recipients who may know: never
 * someone with a block between them and the actor.
 */
export const publishTo = (
  c: Context,
  userIds: Iterable<number>,
  message: ((userId: number) => ChatsServerMessage) | ChatsServerMessage,
): void => {
  c.get("realtime").sendToUsers(
    chatsChannel,
    [...new Set(userIds)].map(userId => ({
      data: typeof message === "function" ? message(userId) : message,
      userId,
    })),
  );
};

/** To every open global chat, and nobody else. */
export const publishToGlobal = (
  c: Context,
  message: ChatsServerMessage,
): void => {
  c.get("realtime").toRoom(GLOBAL_ROOM, chatsChannel, message);
};

/** The viewer's own tabs and devices: their badge, inbox, limits or settings changed. */
export const publishAccount = (c: Context, userIds: Iterable<number>): void => {
  publishTo(c, userIds, { eventId: newEventId(), type: "account" });
};

/** A conversation's members, state or details changed. */
export const publishConversation = (
  c: Context,
  userIds: Iterable<number>,
  conversationId: number,
): void => {
  publishTo(c, userIds, {
    conversationId,
    eventId: newEventId(),
    type: "conversation",
  });
};

/** These members lost access: their browsers drop everything of it at once. */
export const publishRevoked = (
  c: Context,
  userIds: Iterable<number>,
  conversationId: number,
): void => {
  publishTo(c, userIds, {
    conversationId,
    eventId: newEventId(),
    type: "revoked",
  });
};
