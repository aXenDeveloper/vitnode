import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, count, eq, gt, isNull, or, sql } from "drizzle-orm";

import type { Badge } from "@/contract/conversations";

import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";
import { roleSettings } from "@/role-settings";

import type { Actor, Db } from "./viewer";

import { UNREAD_MAX, unreadCounts } from "./inbox-activity";
import {
  isAudible,
  isIncomingRequest,
  isInInbox,
  isMine,
} from "./inbox-query";
import { loadRelations } from "./relations";
import { loadChatsSettings } from "./settings";

/** Unanswered group invitations the viewer can still accept. */
export const openInvitesTo = (viewerId: number) =>
  and(
    eq(chats_invites.inviteeId, viewerId),
    eq(chats_invites.status, "pending"),
    gt(chats_invites.expiresAt, new Date()),
    isNull(chats_conversations.deletedAt),
    sql`not exists (select 1 from "core_user_blocks" b where b."level" = 'block' and ((b."userId" = ${viewerId} and b."blockedUserId" = ${chats_invites.inviterId}) or (b."userId" = ${chats_invites.inviterId} and b."blockedUserId" = ${viewerId})))`,
  );

const loadPrivateUnread = async (
  db: Db,
  viewerId: number,
): Promise<{ audible: number; muted: number }> => {
  const unread = unreadCounts(db, viewerId);
  const audible = isAudible();
  const isUnread = sql`(${chats_members.markedUnread} or ${unread.total} > 0)`;
  // With alerts only for mentions, other messages are muted activity.
  const isAudibleUnread = sql`(${audible} and (${chats_members.markedUnread} or ${unread.mentions} > 0 or (${chats_members.notificationMode} is distinct from 'mentions' and ${unread.total} > 0)))`;
  const [row] = await db
    .select({
      audible: sql<number>`(count(*) filter (where ${isAudibleUnread}))::int`,
      total: sql<number>`(count(*) filter (where ${isUnread}))::int`,
    })
    .from(chats_members)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_members.conversationId),
    )
    .leftJoinLateral(unread, sql`true`)
    .where(
      and(
        isMine(viewerId),
        isInInbox(viewerId),
        isNull(chats_members.archivedAt),
        or(
          eq(chats_members.markedUnread, true),
          gt(chats_conversations.lastSequence, chats_members.lastReadSequence),
        ),
      ),
    );
  const all = row?.total ?? 0;
  const heard = row?.audible ?? 0;

  return { audible: heard, muted: all - heard };
};

const loadGlobalUnread = async (
  db: Db,
  viewerId: number,
): Promise<{ mentions: number; unread: number }> => {
  const unread = unreadCounts(db, viewerId);
  const [row] = await db
    .select({ mentions: unread.mentions, unread: unread.total })
    .from(chats_members)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_members.conversationId),
    )
    .leftJoinLateral(unread, sql`true`)
    .where(and(isMine(viewerId), eq(chats_conversations.kind, "global")))
    .limit(1);

  return {
    mentions: Math.min(row?.mentions ?? 0, UNREAD_MAX),
    unread: Math.min(row?.unread ?? 0, UNREAD_MAX),
  };
};

/** Requests of others and group invitations waiting for the viewer's answer. */
const countRequests = async (db: Db, viewer: Actor): Promise<number> => {
  const relations = await loadRelations(db, viewer.id);
  const [requests, [invites]] = await Promise.all([
    db
      .select({ initiatorId: chats_conversations.initiatorId })
      .from(chats_members)
      .innerJoin(
        chats_conversations,
        eq(chats_conversations.id, chats_members.conversationId),
      )
      .where(and(isMine(viewer.id), isIncomingRequest(viewer.id))),
    db
      .select({ value: count() })
      .from(chats_invites)
      .innerJoin(
        chats_conversations,
        eq(chats_conversations.id, chats_invites.conversationId),
      )
      .where(openInvitesTo(viewer.id)),
  ]);

  return (
    requests.filter(
      row =>
        row.initiatorId === null ||
        (!relations.blocked.has(row.initiatorId) &&
          !relations.ignored.has(row.initiatorId)),
    ).length + (invites?.value ?? 0)
  );
};

/** The numbers next to Messages. Reading them never creates anything or marks anything read. */
export const loadBadge = async (c: Context, viewer: Actor): Promise<Badge> => {
  const db = c.get("db");
  const [settings, canRead] = await Promise.all([
    loadChatsSettings(db),
    getRoleSetting(c, roleSettings.global.read, viewer),
  ]);
  const isEnabled = settings.globalEnabled && canRead;
  const [own, requests, global] = await Promise.all([
    loadPrivateUnread(db, viewer.id),
    countRequests(db, viewer),
    isEnabled
      ? loadGlobalUnread(db, viewer.id)
      : { mentions: 0, unread: 0 },
  ]);

  return {
    global: { ...global, isEnabled },
    mutedUnread: own.muted,
    requests,
    unread: own.audible,
  };
};
