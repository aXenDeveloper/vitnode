import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { core_users } from "@vitnode/api/database/users";
import { camelCase, index, uniqueIndex } from "drizzle-orm/pg-core";

import type { SummaryContent } from "@/contract/ai";

import { chats_conversations } from "./conversations";
import { chats_messages } from "./messages";

/**
 * A message in another language. `scope` hashes who consented and what was
 * sent, so a changed member list or consent never matches an old row; reading
 * one still checks access and consent first. Short-lived, and gone with the
 * message.
 */
export const chats_translations = camelCase.table.withRLS(
  "chats_translations",
  t => ({
    id: t.serial().primaryKey(),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    messageId: t
      .integer()
      .notNull()
      .references(() => chats_messages.id, { onDelete: "cascade" }),
    messageVersion: t.integer().notNull(),
    targetLocale: t.varchar({ length: 32 }).notNull(),
    sourceLocale: t.varchar({ length: 32 }),
    modelId: t.varchar({ length: 100 }).notNull(),
    promptVersion: t.integer().notNull(),
    scope: t.varchar({ length: 64 }).notNull(),
    body: t.jsonb().$type<RichTextDocument>().notNull(),
    expiresAt: t.timestamp().notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("chats_translations_key").on(
      t.messageId,
      t.messageVersion,
      t.targetLocale,
      t.modelId,
      t.promptVersion,
      t.scope,
    ),
    index("chats_translations_conversation_idx").on(t.conversationId),
    index("chats_translations_expiry_idx").on(t.expiresAt),
  ],
);

/** One member's summary of one frozen range of unread messages. */
export const chats_summaries = camelCase.table.withRLS(
  "chats_summaries",
  t => ({
    id: t.serial().primaryKey(),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    afterSequence: t.integer().notNull(),
    throughSequence: t.integer().notNull(),
    locale: t.varchar({ length: 32 }).notNull(),
    modelId: t.varchar({ length: 100 }).notNull(),
    promptVersion: t.integer().notNull(),
    scope: t.varchar({ length: 64 }).notNull(),
    /** Message id → the version the summary read. */
    sources: t.jsonb().$type<Record<string, number>>().notNull(),
    content: t.jsonb().$type<SummaryContent>().notNull(),
    expiresAt: t.timestamp().notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("chats_summaries_key").on(
      t.userId,
      t.conversationId,
      t.afterSequence,
      t.throughSequence,
      t.locale,
      t.scope,
    ),
    index("chats_summaries_conversation_idx").on(t.conversationId),
    index("chats_summaries_expiry_idx").on(t.expiresAt),
  ],
);
