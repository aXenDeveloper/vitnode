import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { core_files } from "@vitnode/api/database/files";
import { core_users } from "@vitnode/api/database/users";
import { type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  camelCase,
  check,
  customType,
  index,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { ContentReference, SystemEvent } from "@/contract/messages";
import type { FileKind, ScheduledStatus } from "@/contract/values";

import { SCHEDULED_STATUSES } from "@/contract/values";

import { chats_conversations } from "./conversations";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const inList = (values: readonly string[]): SQL =>
  sql.raw(values.map(value => `'${value}'`).join(", "));

/**
 * A message. `sequence` is its place in the conversation and never changes;
 * `mutation` is the conversation's counter at its last change. Deleting one
 * empties `body` and `text` and keeps the row as a tombstone, so replies and
 * read positions still line up. `text` is what search, previews and AI may
 * read: it leaves spoilers out.
 */
export const chats_messages = camelCase.table.withRLS(
  "chats_messages",
  t => ({
    id: t.serial().primaryKey(),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    sequence: t.integer().notNull(),
    mutation: t.integer().notNull(),
    senderId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    clientId: t.varchar({ length: 64 }),
    body: t.jsonb().$type<RichTextDocument>(),
    text: t.text().notNull().default(""),
    search: tsvector().generatedAlwaysAs(
      (): SQL => sql`to_tsvector('simple', ${chats_messages.text})`,
    ),
    system: t.jsonb().$type<SystemEvent>(),
    context: t.jsonb().$type<ContentReference>(),
    replyToId: t.integer().references((): AnyPgColumn => chats_messages.id, {
      onDelete: "set null",
    }),
    mentionsAll: t.boolean().notNull().default(false),
    isForwarded: t.boolean().notNull().default(false),
    version: t.integer().notNull().default(1),
    editedAt: t.timestamp(),
    deletedAt: t.timestamp(),
    deletedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("chats_messages_sequence_key").on(t.conversationId, t.sequence),
    uniqueIndex("chats_messages_client_key")
      .on(t.conversationId, t.senderId, t.clientId)
      .where(sql`${t.clientId} IS NOT NULL`),
    index("chats_messages_mutation_idx").on(t.conversationId, t.mutation),
    index("chats_messages_sender_idx").on(t.senderId, t.createdAt),
    index("chats_messages_created_idx").on(t.createdAt),
    index("chats_messages_reply_idx")
      .on(t.replyToId)
      .where(sql`${t.replyToId} IS NOT NULL`),
    index("chats_messages_deleted_by_idx")
      .on(t.deletedById)
      .where(sql`${t.deletedById} IS NOT NULL`),
    index("chats_messages_search_idx").using("gin", t.search),
  ],
);

/** Members a message really mentions, resolved on the server from mention nodes. */
export const chats_mentions = camelCase.table.withRLS(
  "chats_mentions",
  t => ({
    messageId: t
      .integer()
      .notNull()
      .references(() => chats_messages.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
  }),
  t => [
    primaryKey({ columns: [t.messageId, t.userId] }),
    index("chats_mentions_user_idx").on(t.userId, t.messageId),
  ],
);

export const chats_reactions = camelCase.table.withRLS(
  "chats_reactions",
  t => ({
    messageId: t
      .integer()
      .notNull()
      .references(() => chats_messages.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    emoji: t.varchar({ length: 64 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.messageId, t.userId, t.emoji] }),
    index("chats_reactions_user_idx").on(t.userId),
  ],
);

export const chats_pins = camelCase.table.withRLS(
  "chats_pins",
  t => ({
    messageId: t
      .integer()
      .primaryKey()
      .references(() => chats_messages.id, { onDelete: "cascade" }),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    pinnedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("chats_pins_conversation_idx").on(t.conversationId, t.createdAt)],
);

/** "Remove for me": hides one message from one member only. */
export const chats_hidden = camelCase.table.withRLS(
  "chats_hidden",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    messageId: t
      .integer()
      .notNull()
      .references(() => chats_messages.id, { onDelete: "cascade" }),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.messageId] }),
    index("chats_hidden_message_idx").on(t.messageId),
  ],
);

/**
 * A private file, readable only through this plugin's route by someone who can
 * read its message. Until a message carries it, only the uploader can; unsent
 * ones are cleaned up. The stored file goes when nothing refers to it.
 */
export const chats_files = camelCase.table.withRLS(
  "chats_files",
  t => ({
    id: t.serial().primaryKey(),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    messageId: t
      .integer()
      .references(() => chats_messages.id, { onDelete: "set null" }),
    scheduledId: t
      .integer()
      .references(() => chats_scheduled.id, { onDelete: "set null" }),
    uploaderId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    fileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "set null" }),
    kind: t.varchar({ length: 8 }).$type<FileKind>().notNull(),
    name: t.varchar({ length: 255 }).notNull(),
    mimeType: t.varchar({ length: 127 }).notNull(),
    size: t.integer().notNull(),
    width: t.integer(),
    height: t.integer(),
    position: t.smallint().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    index("chats_files_message_idx").on(t.messageId),
    index("chats_files_conversation_idx").on(t.conversationId, t.messageId),
    index("chats_files_file_idx").on(t.fileId),
    index("chats_files_uploader_idx").on(t.uploaderId),
    index("chats_files_unsent_idx")
      .on(t.createdAt)
      .where(sql`${t.messageId} IS NULL`),
    index("chats_files_scheduled_idx")
      .on(t.scheduledId)
      .where(sql`${t.scheduledId} IS NOT NULL`),
  ],
);

/**
 * A message to send later. The queue job only carries the id: status, time and
 * `version` here decide whether it still sends, and everything about the sender
 * is checked again at that moment.
 */
export const chats_scheduled = camelCase.table.withRLS(
  "chats_scheduled",
  t => ({
    id: t.serial().primaryKey(),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    senderId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    body: t.jsonb().$type<RichTextDocument>().notNull(),
    replyToId: t
      .integer()
      .references(() => chats_messages.id, { onDelete: "set null" }),
    sendAt: t.timestamp().notNull(),
    timeZone: t.varchar({ length: 64 }).notNull(),
    status: t
      .varchar({ length: 9 })
      .$type<ScheduledStatus>()
      .notNull()
      .default("pending"),
    version: t.integer().notNull().default(1),
    messageId: t
      .integer()
      .references(() => chats_messages.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    check(
      "chats_scheduled_status_check",
      sql`${t.status} IN (${inList(SCHEDULED_STATUSES)})`,
    ),
    index("chats_scheduled_due_idx")
      .on(t.sendAt)
      .where(sql`${t.status} = 'pending'`),
    index("chats_scheduled_sender_idx").on(t.senderId, t.status, t.sendAt),
    index("chats_scheduled_conversation_idx").on(t.conversationId),
    index("chats_scheduled_reply_idx")
      .on(t.replyToId)
      .where(sql`${t.replyToId} IS NOT NULL`),
    index("chats_scheduled_message_idx")
      .on(t.messageId)
      .where(sql`${t.messageId} IS NOT NULL`),
  ],
);
