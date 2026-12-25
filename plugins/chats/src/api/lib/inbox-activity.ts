import { core_user_blocks } from "@vitnode/api/database/user-blocks";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import type { SystemEvent } from "@/contract/messages";

import { chats_members } from "@/database/conversations";
import { chats_mentions, chats_messages } from "@/database/messages";

import type { Db } from "./viewer";

import { visibleMessages } from "./access";
import { notBlockedPair } from "./relations";
import { allOf } from "./where";

/** The most unread messages one count looks at, and the most it reports. */
const UNREAD_SCAN = 500;
export const UNREAD_MAX = 100;

/**
 * What counts as unread for the viewer: visible messages somebody else wrote.
 * Those of members they ignore or have a block with do not count, like every other alert.
 */
export const unreadMessages = (db: Db, viewerId: number): SQL =>
  allOf(
    visibleMessages(db, viewerId),
    notBlockedPair(chats_messages.senderId, viewerId),
    isNull(chats_messages.system),
    isNull(chats_messages.deletedAt),
    or(isNull(chats_messages.senderId), ne(chats_messages.senderId, viewerId)),
    sql`not exists (select 1 from ${core_user_blocks} where ${core_user_blocks.userId} = ${viewerId} and ${core_user_blocks.blockedUserId} = ${chats_messages.senderId})`,
  );

/** Unread rows of the `chats_members` row of the surrounding query, newest first. */
const unreadOf = (db: Db, viewerId: number) =>
  db
    .select({
      isMention:
        sql<boolean>`(${chats_messages.mentionsAll} or ${chats_mentions.userId} is not null)`.as(
          "isMention",
        ),
    })
    .from(chats_messages)
    .leftJoin(
      chats_mentions,
      and(
        eq(chats_mentions.messageId, chats_messages.id),
        eq(chats_mentions.userId, viewerId),
      ),
    )
    .where(
      and(
        eq(chats_messages.conversationId, chats_members.conversationId),
        gt(chats_messages.sequence, chats_members.lastReadSequence),
        unreadMessages(db, viewerId),
      ),
    )
    .orderBy(desc(chats_messages.sequence))
    .limit(UNREAD_SCAN);

/** Unread and mention counts next to a `chats_members` row; join it laterally. */
export const unreadCounts = (db: Db, viewerId: number) => {
  const rows = unreadOf(db, viewerId).as("unreadRows");

  return db
    .select({
      mentions:
        sql<number>`(count(*) filter (where ${rows.isMention}))::int`.as(
          "mentions",
        ),
      total: sql<number>`count(*)::int`.as("total"),
    })
    .from(rows)
    .as("unread");
};

export interface Activity {
  last: null | {
    body: null | RichTextDocument;
    createdAt: Date;
    deletedAt: Date | null;
    id: number;
    senderId: null | number;
    sequence: number;
    system: null | SystemEvent;
  };
  mentions: number;
  unread: number;
}

/** The newest visible message and the unread counts of each of the viewer's memberships, in one query. */
export const loadActivity = async (
  db: Db,
  viewerId: number,
  memberIds: readonly number[],
): Promise<Map<number, Activity>> => {
  if (memberIds.length === 0) return new Map();
  const last = db
    .select({
      body: chats_messages.body,
      createdAt: chats_messages.createdAt,
      deletedAt: chats_messages.deletedAt,
      id: chats_messages.id,
      senderId: chats_messages.senderId,
      sequence: chats_messages.sequence,
      system: chats_messages.system,
    })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.conversationId, chats_members.conversationId),
        visibleMessages(db, viewerId),
      ),
    )
    .orderBy(desc(chats_messages.sequence))
    .limit(1)
    .as("last");
  const unread = unreadCounts(db, viewerId);
  const rows = await db
    .select({
      body: last.body,
      createdAt: last.createdAt,
      deletedAt: last.deletedAt,
      id: last.id,
      memberId: chats_members.id,
      mentions: unread.mentions,
      senderId: last.senderId,
      sequence: last.sequence,
      system: last.system,
      total: unread.total,
    })
    .from(chats_members)
    .leftJoinLateral(last, sql`true`)
    .leftJoinLateral(unread, sql`true`)
    .where(inArray(chats_members.id, [...memberIds]));

  return new Map(
    rows.map(({ memberId, mentions, total, ...row }) => [
      memberId,
      {
        last:
          row.id === null || row.createdAt === null || row.sequence === null
            ? null
            : {
                ...row,
                createdAt: row.createdAt,
                id: row.id,
                sequence: row.sequence,
              },
        mentions: Math.min(mentions ?? 0, UNREAD_MAX),
        unread: Math.min(total ?? 0, UNREAD_MAX),
      },
    ]),
  );
};
