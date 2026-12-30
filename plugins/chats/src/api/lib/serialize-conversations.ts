import type { Context } from "hono";

import { CONFIG } from "@vitnode/api/lib/config";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, count, eq, inArray, sql } from "drizzle-orm";

import type {
  Capabilities,
  Conversation,
  ConversationMember,
  ConversationSummary,
  WriteBlock,
} from "@/contract/conversations";
import type { ChatPeople } from "@/contract/messages";
import type { ConversationKind, TranslationMode } from "@/contract/values";

import { chats_members } from "@/database/conversations";
import { chats_files } from "@/database/messages";
import { manifest } from "@/manifest.gen";
import { roleSettings } from "@/role-settings";

import type { Access, ConversationRow, MemberRow } from "./access";
import type { LoadedPreferences } from "./settings";
import type { Actor, Db } from "./viewer";

import { directPeerId, findWriteBlock, loadAccess } from "./access";
import { aiCapabilities } from "./ai/gate";
import { previewOf } from "./body";
import { canAttachFiles } from "./files";
import { loadActivity } from "./inbox-activity";
import { loadGroupSizeLimits } from "./limits";
import { canModerateGlobal } from "./moderators";
import { effectiveNotificationMode } from "./notification-mode";
import { loadPeople } from "./people";
import { statusFor } from "./policy";
import { loadReceipts } from "./receipts";
import { loadChatsSettings, loadPreferencesOf } from "./settings";

const MEMBERS_PAGE_SIZE = 50;

/** A conversation with the viewer's own active stay in it. */
export interface SummaryRow {
  conversation: ConversationRow;
  member: MemberRow;
}

/** The group picture's address: a route that checks membership or a pending invitation. */
export const groupAvatarUrl = (
  row: Pick<ConversationRow, "avatarFileId" | "id">,
): null | string =>
  row.avatarFileId === null
    ? null
    : new URL(
        `/api/${manifest.id}/groups/${String(row.id)}/avatar?v=${String(row.avatarFileId)}`,
        CONFIG.api.origin,
      ).href;

/** Active members of each conversation. Never ask for the global chat. */
export const loadMemberCounts = async (
  db: Db,
  conversationIds: readonly number[],
): Promise<Map<number, number>> => {
  if (conversationIds.length === 0) return new Map();
  const rows = await db
    .select({ id: chats_members.conversationId, value: count() })
    .from(chats_members)
    .where(
      and(
        inArray(chats_members.conversationId, [...conversationIds]),
        eq(chats_members.state, "active"),
      ),
    )
    .groupBy(chats_members.conversationId);

  return new Map(rows.map(row => [row.id, row.value]));
};

const defaultTranslation = (
  kind: ConversationKind,
  preferences: LoadedPreferences,
): TranslationMode =>
  ({
    direct: preferences.translateDirect,
    global: preferences.translateGlobal,
    group: preferences.translateGroup,
  })[kind];

/**
 * Inbox rows as the viewer sees them, in the order given. A fixed number of
 * queries for any number of rows; previews and counters only cover messages
 * they can see.
 */
export const toSummaries = async (
  c: Context,
  db: Db,
  viewer: Actor,
  rows: readonly SummaryRow[],
): Promise<{ conversations: ConversationSummary[]; people: ChatPeople }> => {
  if (rows.length === 0) return { conversations: [], people: {} };
  const settings = await loadChatsSettings(db);
  const [activity, counts, preferences] = await Promise.all([
    loadActivity(
      db,
      viewer.id,
      rows.map(row => row.member.id),
    ),
    loadMemberCounts(
      db,
      rows.flatMap(({ conversation }) =>
        conversation.kind === "global" ? [] : [conversation.id],
      ),
    ),
    loadPreferencesOf(db, settings, viewer.id),
  ]);
  const lastIds = [...activity.values()].flatMap(item =>
    item.last && !item.last.deletedAt ? [item.last.id] : [],
  );
  const withFiles = new Set(
    lastIds.length === 0
      ? []
      : (
          await db
            .selectDistinct({ id: chats_files.messageId })
            .from(chats_files)
            .where(inArray(chats_files.messageId, lastIds))
        ).map(row => row.id),
  );

  const conversations = rows.map(
    ({ conversation, member }): ConversationSummary => {
      const { last, mentions, unread } = activity.get(member.id) ?? {
        last: null,
        mentions: 0,
        unread: 0,
      };

      return {
        avatarUrl: groupAvatarUrl(conversation),
        id: conversation.id,
        kind: conversation.kind,
        lastMessage: last && {
          createdAt: last.createdAt.toISOString(),
          hasFiles: withFiles.has(last.id),
          id: last.id,
          isDeleted: last.deletedAt !== null,
          preview: previewOf(last.body) || null,
          senderId: last.senderId,
          sequence: last.sequence,
          system: last.system?.type ?? null,
        },
        lastMessageAt: (last?.createdAt ?? member.joinedAt).toISOString(),
        lastSequence: conversation.lastSequence,
        memberCount: counts.get(conversation.id) ?? 0,
        name: conversation.name,
        peerId:
          conversation.kind === "direct"
            ? directPeerId(conversation, viewer.id)
            : null,
        status: statusFor(conversation, viewer.id),
        unreadCount: unread,
        unreadMentions: mentions,
        viewer: {
          isArchived: member.archivedAt !== null,
          isMarkedUnread: member.markedUnread,
          isPinned: member.pinnedAt !== null,
          lastReadSequence: member.lastReadSequence,
          mutedUntil:
            member.mutedUntil && member.mutedUntil > new Date()
              ? member.mutedUntil.toISOString()
              : null,
          notificationMode: effectiveNotificationMode(
            conversation.kind,
            member,
          ),
          notificationOverride: member.notificationMode,
          role: member.role,
          translationMode:
            member.translationMode ??
            defaultTranslation(conversation.kind, preferences),
          translationOverride: member.translationMode,
        },
      };
    },
  );
  const people = await loadPeople(
    c,
    conversations.flatMap(item => [item.peerId, item.lastMessage?.senderId]),
  );

  return { conversations, people };
};

const roleRank = sql<number>`case ${chats_members.role} when 'owner' then 0 when 'admin' then 1 else 2 end`;

/** Active members, the owner and admins first. `cursor` is what the page before returned. */
export const loadMembersPage = async (
  db: Db,
  conversation: Pick<ConversationRow, "id" | "kind">,
  cursor?: string,
): Promise<{ members: ConversationMember[]; nextCursor: null | string }> => {
  if (conversation.kind === "global") return { members: [], nextCursor: null };
  const [rank, id] = /^\d{1,9}:\d{1,9}$/.test(cursor ?? "")
    ? (cursor ?? "").split(":").map(Number)
    : [-1, 0];
  const rows = await db
    .select({
      id: chats_members.id,
      joinedAt: chats_members.joinedAt,
      rank: roleRank,
      role: chats_members.role,
      userId: chats_members.userId,
    })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, conversation.id),
        eq(chats_members.state, "active"),
        sql`(${roleRank}, ${chats_members.id}) > (${rank}::int, ${id}::int)`,
      ),
    )
    .orderBy(roleRank, chats_members.id)
    .limit(MEMBERS_PAGE_SIZE + 1);
  const page = rows.slice(0, MEMBERS_PAGE_SIZE);
  const last = page.at(-1);

  return {
    members: page.map(row => ({
      joinedAt: row.joinedAt.toISOString(),
      role: row.role,
      userId: row.userId,
    })),
    nextCursor:
      last && rows.length > page.length
        ? `${String(last.rank)}:${String(last.id)}`
        : null,
  };
};

/** Who may pin: both sides of a direct chat, a group's owner and admins, moderators in the global chat. */
export const canPinHere = async (
  c: Context,
  {
    conversation,
    member,
    viewer,
  }: Pick<Access, "conversation" | "member" | "viewer">,
): Promise<boolean> => {
  if (conversation.kind === "direct") return true;
  if (conversation.kind === "group") return member.role !== "member";

  return await canModerateGlobal(c, viewer, "can_pin");
};

const loadCapabilities = async (
  c: Context,
  db: Db,
  access: Access,
  size: { maxMembers: null | number; memberCount: number },
): Promise<Capabilities> => {
  const { conversation, member, settings, viewer } = access;
  const { kind } = conversation;
  const [
    writeBlock,
    maxLength,
    maxFileMb,
    maySchedule,
    mayMentionAll,
    canAttach,
    mayPin,
    canDeleteAny,
    ai,
  ] = await Promise.all([
    findWriteBlock(c, db, access),
    getRoleSetting(c, roleSettings.messages.max_length, viewer),
    getRoleSetting(c, roleSettings.files.max_size, viewer),
    getRoleSetting(c, roleSettings.messages.schedule, viewer),
    getRoleSetting(c, roleSettings.global.mention_all, viewer),
    canAttachFiles(c, settings, kind, viewer),
    canPinHere(c, access),
    kind === "global" ? canModerateGlobal(c, viewer, "can_remove") : false,
    aiCapabilities(c, db, access),
  ]);
  const canWrite = writeBlock === null;
  const manages = kind === "group" && member.role !== "member";
  const isStopped = (block: null | WriteBlock) =>
    block === "restricted" || block === "not_allowed";

  return {
    ...ai,
    canDeleteAny,
    canInvite:
      manages &&
      canWrite &&
      (size.maxMembers === null || size.memberCount < size.maxMembers),
    canManageGroup: manages && !isStopped(writeBlock),
    canMentionAll: canWrite && kind !== "direct" && mayMentionAll,
    canPin: mayPin && (kind === "global" ? !isStopped(writeBlock) : canWrite),
    canReact: canWrite,
    canReopen: writeBlock === "closed" || writeBlock === "declined",
    canSchedule: canWrite && settings.scheduledEnabled && maySchedule,
    canUpload: canWrite && canAttach,
    canWrite,
    isTextOnly: statusFor(conversation, viewer.id) === "request",
    maxFileMb: maxFileMb ?? 0,
    maxLength: maxLength ?? 0,
    writeBlock,
  };
};

/** One conversation in full, as the member it was loaded for sees it. */
export const toConversation = async (
  c: Context,
  access: Access,
): Promise<Conversation> => {
  const db = c.get("db");
  const { conversation, viewer } = access;
  const isGroup = conversation.kind === "group";
  const [{ conversations, people }, { members }, receipts, sizes] =
    await Promise.all([
      toSummaries(c, db, viewer, [access]),
      loadMembersPage(db, conversation),
      loadReceipts(db, access),
      loadGroupSizeLimits(c, db, isGroup ? [conversation.ownerId] : []),
    ]);
  const [summary] = conversations;
  const maxMembers =
    isGroup && conversation.ownerId !== null
      ? (sizes.get(conversation.ownerId) ?? null)
      : null;
  const isPending = summary.status === "request";

  return {
    ...summary,
    capabilities: await loadCapabilities(c, db, access, {
      maxMembers,
      memberCount: summary.memberCount,
    }),
    createdAt: conversation.createdAt.toISOString(),
    description: conversation.description,
    maxMembers,
    members,
    mutation: conversation.mutation,
    ownerId: conversation.ownerId,
    people: {
      ...people,
      ...(await loadPeople(c, [
        ...members.map(member => member.userId),
        ...receipts.map(receipt => receipt.userId),
      ])),
    },
    receipts,
    requestExpiresAt: isPending
      ? (conversation.requestExpiresAt?.toISOString() ?? null)
      : null,
    shareHistory: conversation.shareHistory,
    version: conversation.version,
  };
};

/** Loads a conversation for someone in it and answers it in full; 404 for everybody else. */
export const readConversation = async (
  c: Context,
  viewer: Actor,
  id: number,
): Promise<Conversation> =>
  await toConversation(
    c,
    await loadAccess(c, c.get("db"), { conversationId: id, viewer }),
  );
