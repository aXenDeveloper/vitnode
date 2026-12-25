import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { and, desc, eq, isNull, sql } from "drizzle-orm";

import {
  chats_conversations,
  chats_invites,
  chats_members,
  chats_restrictions,
} from "@/database/conversations";
import {
  chats_files,
  chats_messages,
  chats_reactions,
  chats_scheduled,
} from "@/database/messages";
import { chats_preferences } from "@/database/settings";

import type { Db } from "./viewer";

import { eraseMember } from "./personal-data-erase";

/** Newest first; an export this large would not fit in memory whole. */
const MAX_ROWS = 50_000;

const exportMessages = async (db: Db, userId: number) =>
  await db
    .select({
      context: chats_messages.context,
      conversationId: chats_messages.conversationId,
      createdAt: chats_messages.createdAt,
      editedAt: chats_messages.editedAt,
      id: chats_messages.id,
      isForwarded: chats_messages.isForwarded,
      body: chats_messages.body,
    })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.senderId, userId),
        isNull(chats_messages.deletedAt),
      ),
    )
    .orderBy(desc(chats_messages.id))
    .limit(MAX_ROWS + 1);

const exportMemberships = async (db: Db, userId: number) =>
  await db
    .select({
      archivedAt: chats_members.archivedAt,
      conversationId: chats_members.conversationId,
      // What a group they left is called now is not theirs to know.
      groupName: sql<
        null | string
      >`case when ${chats_members.state} = 'active' then ${chats_conversations.name} end`,
      joinedAt: chats_members.joinedAt,
      kind: chats_conversations.kind,
      leftAt: chats_members.leftAt,
      mutedUntil: chats_members.mutedUntil,
      notificationMode: chats_members.notificationMode,
      pinnedAt: chats_members.pinnedAt,
      role: chats_members.role,
      state: chats_members.state,
      translationMode: chats_members.translationMode,
    })
    .from(chats_members)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_members.conversationId),
    )
    .where(eq(chats_members.userId, userId))
    .orderBy(desc(chats_members.id));

/**
 * What chats know about one member, for their data download and for when their
 * account goes. The download holds what they wrote themselves, scheduled
 * messages included, the names of files they sent, their conversations and
 * their choices - never what anyone wrote to them.
 */
export const chatsPersonalData = definePersonalData({
  erase: async ({ c, tx, userId }) => {
    await eraseMember(c, tx, userId);
  },
  export: async ({ c, userId }) => {
    const db = c.get("db");
    const [messages, conversations, files, reactions, scheduled] =
      await Promise.all([
        exportMessages(db, userId),
        exportMemberships(db, userId),
        db
          .select({
            conversationId: chats_files.conversationId,
            createdAt: chats_files.createdAt,
            messageId: chats_files.messageId,
            mimeType: chats_files.mimeType,
            name: chats_files.name,
            size: chats_files.size,
          })
          .from(chats_files)
          .where(eq(chats_files.uploaderId, userId))
          .orderBy(desc(chats_files.id))
          .limit(MAX_ROWS),
        db
          .select({
            createdAt: chats_reactions.createdAt,
            emoji: chats_reactions.emoji,
            messageId: chats_reactions.messageId,
          })
          .from(chats_reactions)
          .where(eq(chats_reactions.userId, userId))
          .limit(MAX_ROWS),
        db
          .select({
            body: chats_scheduled.body,
            conversationId: chats_scheduled.conversationId,
            sendAt: chats_scheduled.sendAt,
            status: chats_scheduled.status,
            timeZone: chats_scheduled.timeZone,
          })
          .from(chats_scheduled)
          .where(eq(chats_scheduled.senderId, userId))
          .orderBy(desc(chats_scheduled.id)),
      ]);
    const [invitations, silences, preferences] = await Promise.all([
      db
        .select({
          conversationId: chats_invites.conversationId,
          createdAt: chats_invites.createdAt,
          status: chats_invites.status,
        })
        .from(chats_invites)
        .where(eq(chats_invites.inviteeId, userId)),
      db
        .select({
          createdAt: chats_restrictions.createdAt,
          expiresAt: chats_restrictions.expiresAt,
          reason: chats_restrictions.reason,
          revokedAt: chats_restrictions.revokedAt,
        })
        .from(chats_restrictions)
        .where(eq(chats_restrictions.userId, userId)),
      db
        .select()
        .from(chats_preferences)
        .where(eq(chats_preferences.userId, userId))
        .limit(1),
    ]);

    return {
      conversations,
      files,
      globalChatSilences: silences,
      invitations,
      messages: messages.slice(0, MAX_ROWS),
      messagesTruncated: messages.length > MAX_ROWS,
      preferences: preferences[0] ?? null,
      reactions,
      scheduledMessages: scheduled,
    };
  },
});
