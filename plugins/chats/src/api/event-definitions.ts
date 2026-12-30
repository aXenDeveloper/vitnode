import { z } from "zod";

import { defineEvent } from "@/api/builders";
import { CONVERSATION_KINDS } from "@/contract/values";

const zodId = z.number().int().positive();

/**
 * A member's message was written: sent, scheduled earlier or forwarded. Emitted
 * once per message after the write, never with its text. Reading the message
 * needs the reader's own access; a listener must not pass it on to anyone else.
 */
export const chatsMessageCreatedEvent = defineEvent({
  name: "chats.message.created",
  payload: z.object({
    conversationId: zodId,
    kind: z.enum(CONVERSATION_KINDS),
    messageId: zodId,
    senderId: zodId,
  }),
});

/** A message was deleted for everyone. Its text and files are already gone. */
export const chatsMessageDeletedEvent = defineEvent({
  name: "chats.message.deleted",
  payload: z.object({
    /** Its sender, or the moderator who removed it from the global chat. */
    actorId: zodId,
    conversationId: zodId,
    messageId: zodId,
  }),
});

/**
 * A member started a conversation: a direct one, a message request
 * (`isRequest`) or a group. Not emitted when an existing one is written in or
 * reopened.
 */
export const chatsConversationCreatedEvent = defineEvent({
  name: "chats.conversation.created",
  payload: z.object({
    conversationId: zodId,
    isRequest: z.boolean(),
    kind: z.enum(["direct", "group"]),
    startedById: zodId,
  }),
});

/** A message request was accepted. Declining one emits nothing: its sender is not told. */
export const chatsRequestAcceptedEvent = defineEvent({
  name: "chats.request.accepted",
  payload: z.object({ acceptedById: zodId, conversationId: zodId }),
});

/** For `buildApiPlugin({ eventDefinitions })`. */
export const chatsEventDefinitions = [
  chatsConversationCreatedEvent,
  chatsMessageCreatedEvent,
  chatsMessageDeletedEvent,
  chatsRequestAcceptedEvent,
];
