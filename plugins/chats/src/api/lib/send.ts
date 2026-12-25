import type { Context } from "hono";

import { lockContentAuthorStanding } from "@vitnode/api/lib/moderation/sanctions/load";
import { eq } from "drizzle-orm";

import type { SendMessageInput } from "@/contract/messages";
import type { ConversationKind } from "@/contract/values";

import { chats_conversations } from "@/database/conversations";

import type { MessageRow } from "./message-row";
import type { Actor, Db } from "./viewer";

import { assertCanWrite, directPeerId, loadAccess } from "./access";
import { deliverChange } from "./deliver";
import { refuse } from "./errors";
import { chatsMessageCreatedEvent } from "@/api/event-definitions";
import { holdBlocksBetween } from "./relations";
import { contextOn } from "./request-context";
import {
  findReplay,
  holdSends,
  prepareDraft,
  writeMessage,
  type WriteOptions,
} from "./write-message";

export { appendSystemMessage, bumpMutation } from "./write-message";

export interface SendMessageArgs extends WriteOptions {
  conversationId: number;
  input: SendMessageInput;
  /** Runs in the same transaction, only when the message is written now and not when it is repeated. */
  inTransaction?: (tx: Db, row: MessageRow) => Promise<void>;
  viewer: Actor;
}

/** Tells browsers and other plugins about a message that was just written. */
export const announceMessage = async (
  c: Context,
  kind: ConversationKind,
  row: MessageRow,
): Promise<void> => {
  const { conversationId, id: messageId, senderId } = row;
  await deliverChange(c, { conversationId, isNew: true, row });
  if (senderId === null) return;
  await c
    .get("events")
    .emit(chatsMessageCreatedEvent, {
      conversationId,
      kind,
      messageId,
      senderId,
    });
};

/**
 * Holds what a write in one conversation depends on, in the one order every
 * chats transaction uses: the sender's standing, their sends, blocks with the
 * other side, then the conversation's row. 404 unless they are in it.
 */
export const holdForWrite = async (
  scoped: Context,
  tx: Db,
  { conversationId, viewer }: { conversationId: number; viewer: Actor },
) => {
  await lockContentAuthorStanding(tx, viewer.id);
  await holdSends(tx, viewer.id);
  const [pair] = await tx
    .select({
      directHighId: chats_conversations.directHighId,
      directLowId: chats_conversations.directLowId,
      kind: chats_conversations.kind,
    })
    .from(chats_conversations)
    .where(eq(chats_conversations.id, conversationId))
    .limit(1);
  if (!pair) return refuse("not_found");
  const peerId = pair.kind === "direct" ? directPeerId(pair, viewer.id) : null;
  if (peerId !== null) await holdBlocksBetween(tx, viewer.id, peerId);

  return await loadAccess(scoped, tx, { conversationId, lock: true, viewer });
};

/**
 * Writes one member's message and announces it: the only way in, for a reply
 * in the browser, a scheduled message or a forwarded one. Everything about the
 * sender, the other side and the limits is read again inside the transaction.
 * Repeating a `clientId` returns the first message and does nothing else.
 */
export const sendMessage = async (
  c: Context,
  {
    conversationId,
    inTransaction,
    input,
    isForwarded = false,
    isScheduled = false,
    viewer,
  }: SendMessageArgs,
): Promise<MessageRow> => {
  const draft = await prepareDraft(contextOn(c, c.get("db")), viewer, input);
  const { isNew, kind, row } = await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    const access = await holdForWrite(scoped, tx, { conversationId, viewer });
    const { kind } = access.conversation;
    const replay = await findReplay(tx, {
      clientId: input.clientId,
      conversationId,
      senderId: viewer.id,
    });
    if (replay) return { isNew: false, kind, row: replay };
    await assertCanWrite(scoped, tx, access);
    const written = await writeMessage(scoped, tx, access, draft, {
      isForwarded,
      isScheduled,
    });
    await inTransaction?.(tx, written);

    return { isNew: true, kind, row: written };
  });
  if (isNew) await announceMessage(c, kind, row);

  return row;
};
