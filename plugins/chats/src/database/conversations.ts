import { core_files } from "@vitnode/api/database/files";
import { core_users } from "@vitnode/api/database/users";
import { type SQL, sql } from "drizzle-orm";
import { camelCase, check, index, uniqueIndex } from "drizzle-orm/pg-core";

import type {
  ConversationKind,
  ConversationStatus,
  InviteStatus,
  MemberRole,
  MemberState,
  NotificationMode,
  TranslationMode,
} from "@/contract/values";

import {
  CONVERSATION_KINDS,
  CONVERSATION_STATUSES,
  INVITE_STATUSES,
  MEMBER_ROLES,
  MEMBER_STATES,
  NOTIFICATION_MODES,
  TRANSLATION_MODES,
} from "@/contract/values";

// Inlined, because a CHECK constraint's DDL cannot carry bind parameters.
const inList = (values: readonly string[]): SQL =>
  sql.raw(values.map(value => `'${value.replaceAll("'", "''")}'`).join(", "));

/**
 * One direct chat, group or the site's only global chat. `lastSequence` numbers
 * the messages and `mutation` counts every change to them, so a client can ask
 * what it missed; both only move while this row is locked. A pair has one
 * direct conversation for life, keyed by the lower and higher member id; those
 * become null when the account is deleted, and the other side keeps its history.
 */
export const chats_conversations = camelCase.table.withRLS(
  "chats_conversations",
  t => ({
    id: t.serial().primaryKey(),
    kind: t.varchar({ length: 8 }).$type<ConversationKind>().notNull(),
    status: t
      .varchar({ length: 8 })
      .$type<ConversationStatus>()
      .notNull()
      .default("open"),
    directLowId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    directHighId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    /** Whose active capacity a direct conversation uses: who started or last reopened it. */
    initiatorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    /** The group's owner; capacity and size limits come from their roles. */
    ownerId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    closedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    requestExpiresAt: t.timestamp(),
    name: t.varchar({ length: 80 }),
    description: t.varchar({ length: 500 }),
    avatarFileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "set null" }),
    /** New members see what was written before they joined. */
    shareHistory: t.boolean().notNull().default(false),
    lastSequence: t.integer().notNull().default(0),
    mutation: t.integer().notNull().default(0),
    lastMessageAt: t.timestamp().notNull().defaultNow(),
    version: t.integer().notNull().default(1),
    deletedAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    check(
      "chats_conversations_kind_check",
      sql`${t.kind} IN (${inList(CONVERSATION_KINDS)})`,
    ),
    check(
      "chats_conversations_status_check",
      sql`${t.status} IN (${inList(CONVERSATION_STATUSES)})`,
    ),
    check(
      "chats_conversations_pair_check",
      sql`${t.directLowId} < ${t.directHighId}`,
    ),
    uniqueIndex("chats_conversations_pair_key")
      .on(t.directLowId, t.directHighId)
      .where(sql`${t.kind} = 'direct'`),
    uniqueIndex("chats_conversations_global_key")
      .on(t.kind)
      .where(sql`${t.kind} = 'global'`),
    index("chats_conversations_initiator_idx")
      .on(t.initiatorId)
      .where(sql`${t.kind} = 'direct' AND ${t.status} = 'open'`),
    index("chats_conversations_owner_idx")
      .on(t.ownerId)
      .where(sql`${t.kind} = 'group' AND ${t.deletedAt} IS NULL`),
    index("chats_conversations_request_expiry_idx")
      .on(t.requestExpiresAt)
      .where(sql`${t.status} = 'request'`),
  ],
);

/**
 * One stay in a conversation. Joining again adds a row, so what was written
 * while the member was away stays hidden: they see messages after
 * `visibleAfter` and, once the stay ended, up to `visibleUntil`. Read positions
 * are private; receipts are derived from them only when both sides share them.
 * The global chat gets a row the first time a member opens it.
 */
export const chats_members = camelCase.table.withRLS(
  "chats_members",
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
    role: t
      .varchar({ length: 8 })
      .$type<MemberRole>()
      .notNull()
      .default("member"),
    state: t
      .varchar({ length: 8 })
      .$type<MemberState>()
      .notNull()
      .default("active"),
    visibleAfter: t.integer().notNull().default(0),
    visibleUntil: t.integer(),
    lastDeliveredSequence: t.integer().notNull().default(0),
    lastReadSequence: t.integer().notNull().default(0),
    /** Set by "Mark unread"; cleared by reading on. Never shared. */
    markedUnread: t.boolean().notNull().default(false),
    pinnedAt: t.timestamp(),
    archivedAt: t.timestamp(),
    /** `null` follows the default for the conversation's kind. */
    notificationMode: t.varchar({ length: 8 }).$type<NotificationMode>(),
    mutedUntil: t.timestamp(),
    /** `null` follows the member's default for the conversation's kind. */
    translationMode: t.varchar({ length: 8 }).$type<TranslationMode>(),
    joinedAt: t.timestamp().notNull().defaultNow(),
    leftAt: t.timestamp(),
  }),
  t => [
    check(
      "chats_members_role_check",
      sql`${t.role} IN (${inList(MEMBER_ROLES)})`,
    ),
    check(
      "chats_members_state_check",
      sql`${t.state} IN (${inList(MEMBER_STATES)})`,
    ),
    check(
      "chats_members_notification_mode_check",
      sql`${t.notificationMode} IN (${inList(NOTIFICATION_MODES)})`,
    ),
    check(
      "chats_members_translation_mode_check",
      sql`${t.translationMode} IN (${inList(TRANSLATION_MODES)})`,
    ),
    uniqueIndex("chats_members_active_key")
      .on(t.conversationId, t.userId)
      .where(sql`${t.state} = 'active'`),
    index("chats_members_conversation_idx").on(t.conversationId, t.userId),
    index("chats_members_inbox_idx")
      .on(t.userId, t.conversationId)
      .where(sql`${t.state} = 'active'`),
  ],
);

/** Group invitations. One pending invitation per group and member. */
export const chats_invites = camelCase.table.withRLS(
  "chats_invites",
  t => ({
    id: t.serial().primaryKey(),
    conversationId: t
      .integer()
      .notNull()
      .references(() => chats_conversations.id, { onDelete: "cascade" }),
    inviterId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    inviteeId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    status: t
      .varchar({ length: 9 })
      .$type<InviteStatus>()
      .notNull()
      .default("pending"),
    expiresAt: t.timestamp().notNull(),
    respondedAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    check(
      "chats_invites_status_check",
      sql`${t.status} IN (${inList(INVITE_STATUSES)})`,
    ),
    uniqueIndex("chats_invites_pending_key")
      .on(t.conversationId, t.inviteeId)
      .where(sql`${t.status} = 'pending'`),
    index("chats_invites_invitee_idx")
      .on(t.inviteeId, t.createdAt)
      .where(sql`${t.status} = 'pending'`),
    index("chats_invites_inviter_idx").on(t.inviterId),
    index("chats_invites_expiry_idx")
      .on(t.expiresAt)
      .where(sql`${t.status} = 'pending'`),
  ],
);

/**
 * Every start of a conversation, for the rolling 24-hour limit: a request sent
 * again is one more. A row outlives a deleted conversation, so deleting one
 * never gives a start back.
 */
export const chats_starts = camelCase.table.withRLS(
  "chats_starts",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    conversationId: t.integer().notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("chats_starts_user_created_idx").on(t.userId, t.createdAt)],
);

/** A temporary silence in the global chat. */
export const chats_restrictions = camelCase.table.withRLS(
  "chats_restrictions",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    actorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    reason: t.varchar({ length: 500 }).notNull(),
    expiresAt: t.timestamp().notNull(),
    revokedAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("chats_restrictions_user_idx").on(t.userId, t.expiresAt)],
);
