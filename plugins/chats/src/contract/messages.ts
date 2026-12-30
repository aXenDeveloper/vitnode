import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { zodContentPublicPerson } from "@vitnode/api/content/public-person";
import { z } from "zod";

import { zodText } from "./text";
import { FILE_KINDS, SYSTEM_EVENTS } from "./values";

/** Whoever a chats response names, keyed by member id in `people`. A missing id is a deleted account. */
export const zodPeople = z.record(z.string(), zodContentPublicPerson);
export type ChatPeople = z.infer<typeof zodPeople>;

const zodId = z.number().int().positive();

/**
 * A rich-text body in and out of the API. The server rebuilds it from the
 * nodes and marks `CHAT_NODES` and `CHAT_MARKS` allow before storing it.
 */
export const zodBody = z.custom<RichTextDocument>(
  value =>
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    value.type === "doc",
);

export const CHAT_NODES = [
  "doc",
  "paragraph",
  "text",
  "hardBreak",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "codeBlock",
  "mention",
  "mentionAll",
  "emoji",
] as const;
export const CHAT_MARKS = [
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
  "spoiler",
] as const;

/** A page of another plugin a message is about, resolved for each reader when it is read. */
export const zodContentReference = z.object({
  pluginId: zodText().min(1).max(100),
  type: zodText().min(1).max(100),
  id: zodText().min(1).max(64),
});
export type ContentReference = z.infer<typeof zodContentReference>;

/** `available: false` when the reader may no longer open the page; nothing about it is sent then. */
export const zodContentCard = z.union([
  z.object({
    available: z.literal(true),
    pluginId: z.string(),
    type: z.string(),
    title: z.string(),
    excerpt: z.string().nullable(),
    imageUrl: z.string().nullable(),
    url: z.string(),
  }),
  z.object({ available: z.literal(false) }),
]);
export type ContentCard = z.infer<typeof zodContentCard>;

export const zodChatFile = z.object({
  id: zodId,
  kind: z.enum(FILE_KINDS),
  name: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  /** `false` once the stored file is gone. Bytes come from `GET /files/{id}`. */
  available: z.boolean(),
});
export type ChatFile = z.infer<typeof zodChatFile>;

export const zodSystemEvent = z.object({
  type: z.enum(SYSTEM_EVENTS),
  /** Who did it; `null` for the system. */
  actorId: z.number().int().nullable(),
  /** Whom it concerns. */
  targetId: z.number().int().nullable(),
  /** The new group name or member role. */
  value: z.string().nullable(),
});
export type SystemEvent = z.infer<typeof zodSystemEvent>;

/** The message a reply answers. `unavailable`: deleted, hidden or not visible to this reader. */
export const zodReplyPreview = z.union([
  z.object({
    state: z.literal("available"),
    id: zodId,
    sequence: z.number().int(),
    senderId: z.number().int().nullable(),
    preview: z.string(),
  }),
  z.object({ state: z.literal("unavailable") }),
]);

export const zodReaction = z.object({
  emoji: z.string(),
  count: z.number().int(),
  mine: z.boolean(),
});
export type ChatReaction = z.infer<typeof zodReaction>;

export const zodMessage = z.object({
  id: zodId,
  conversationId: zodId,
  sequence: z.number().int(),
  version: z.number().int(),
  /** `null` once the account is deleted, and for system messages. */
  senderId: z.number().int().nullable(),
  /** The sender's own mutation id, only on their own messages. */
  clientId: z.string().nullable(),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
  isDeleted: z.boolean(),
  /** The reader ignores the sender: collapse it. */
  isIgnored: z.boolean(),
  isForwarded: z.boolean(),
  isPinned: z.boolean(),
  mentionsMe: z.boolean(),
  /** Still inside the reader's edit window and theirs to edit. */
  editableUntil: z.string().nullable(),
  /** `null` for deleted and system messages. */
  body: zodBody.nullable(),
  replyTo: zodReplyPreview.nullable(),
  reactions: z.array(zodReaction),
  files: z.array(zodChatFile),
  context: zodContentCard.nullable(),
  system: zodSystemEvent.nullable(),
});
export type ChatMessage = z.infer<typeof zodMessage>;

/** Oldest first. `mutation` is the conversation's change counter the page reflects. */
export const zodMessagePage = z.object({
  messages: z.array(zodMessage),
  people: zodPeople,
  hasBefore: z.boolean(),
  hasAfter: z.boolean(),
  mutation: z.number().int(),
});
export type MessagePage = z.infer<typeof zodMessagePage>;

/**
 * What changed after `since`: new, edited, deleted and reacted-to messages.
 * `removedIds` are ones this reader can no longer see, and everything before the
 * sequence `keptFrom` was deleted for its age. `reset` means too much
 * changed to list: drop the loaded pages and read them again.
 */
export const zodMessageChanges = z.object({
  messages: z.array(zodMessage),
  people: zodPeople,
  removedIds: z.array(zodId),
  keptFrom: z.number().int(),
  mutation: z.number().int(),
  reset: z.boolean(),
});
export type MessageChanges = z.infer<typeof zodMessageChanges>;

/** `clientId` is a fresh random id per send; repeating one returns the first result. */
export const zodSendMessage = z.object({
  clientId: zodText().min(8).max(64),
  body: zodBody,
  replyToId: zodId.nullish(),
  fileIds: z.array(zodId).max(10).optional(),
  context: zodContentReference.nullish(),
});
export type SendMessageInput = z.infer<typeof zodSendMessage>;

export const zodScheduledMessage = z.object({
  id: zodId,
  conversationId: zodId,
  body: zodBody,
  sendAt: z.string(),
  timeZone: z.string(),
  status: z.enum(["pending", "sent", "cancelled", "failed"]),
  version: z.number().int(),
  files: z.array(zodChatFile),
});
export type ScheduledMessage = z.infer<typeof zodScheduledMessage>;

export const zodSearchResult = z.object({
  messageId: zodId,
  sequence: z.number().int(),
  senderId: z.number().int().nullable(),
  createdAt: z.string(),
  snippet: z.string(),
});
export type SearchResult = z.infer<typeof zodSearchResult>;
