import type { AnyColumn } from "drizzle-orm";

import { core_users } from "@vitnode/api/database/users";
import {
  and,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import type { InboxFilter } from "@/contract/conversations";

import { INBOX_PAGE_SIZE } from "@/contract/values";
import { chats_conversations, chats_members } from "@/database/conversations";
import { chats_messages } from "@/database/messages";

import type { SummaryRow } from "./serialize-conversations";
import type { Db } from "./viewer";

import { visibleMessages } from "./access";
import { unreadCounts } from "./inbox-activity";
import { allOf } from "./where";

/** `LIKE` text that matches the words as typed. */
export const likeOf = (text: string): string =>
  `%${text.replaceAll(/[\\%_]/g, String.raw`\$&`)}%`;

/** The other member's id of a direct conversation, in SQL. */
const peerOf = (viewerId: number): SQL =>
  sql`case when ${chats_conversations.directLowId} = ${viewerId} then ${chats_conversations.directHighId} else ${chats_conversations.directLowId} end`;

/** Somebody else's request still waiting for the viewer. */
export const isIncomingRequest = (viewerId: number): SQL =>
  allOf(
    eq(chats_conversations.status, "request"),
    sql`${chats_conversations.initiatorId} is distinct from ${viewerId}`,
    gt(chats_conversations.requestExpiresAt, new Date()),
    isNull(chats_conversations.closedById),
  );

/**
 * What belongs in the viewer's inbox outside of "Requests": not the site's
 * global chat, and no request of somebody else they have not accepted.
 */
export const isInInbox = (viewerId: number): SQL =>
  allOf(
    ne(chats_conversations.kind, "global"),
    or(
      ne(chats_conversations.kind, "direct"),
      eq(chats_conversations.initiatorId, viewerId),
      sql`${chats_conversations.status} not in ('request', 'declined')`,
    ),
  );

/** The viewer's active places in conversations that still exist. */
export const isMine = (viewerId: number): SQL =>
  allOf(
    eq(chats_members.userId, viewerId),
    eq(chats_members.state, "active"),
    isNull(chats_conversations.deletedAt),
  );

interface Cursor {
  at: number;
  id: number;
  isPinned: boolean;
}

const parseCursor = (cursor: string | undefined): Cursor | null => {
  const match = /^([01])\.(\d{1,15})\.(\d{1,10})$/.exec(cursor ?? "");

  return match
    ? { at: Number(match[2]), id: Number(match[3]), isPinned: match[1] === "1" }
    : null;
};

/**
 * One page of the viewer's inbox: pinned conversations, then by the newest
 * message they can see - one they cannot see never moves a row.
 */
export const loadInboxRows = async (
  db: Db,
  viewerId: number,
  {
    cursor,
    filter,
    search,
  }: { cursor?: string; filter: InboxFilter; search?: string },
): Promise<{ nextCursor: null | string; rows: SummaryRow[] }> => {
  const last = db
    .select({ createdAt: chats_messages.createdAt })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.conversationId, chats_members.conversationId),
        visibleMessages(db, viewerId),
      ),
    )
    .orderBy(desc(chats_messages.sequence))
    .limit(1)
    .as("lastVisible");
  // Whole milliseconds, which is all a cursor can carry.
  const at = sql<string>`floor(extract(epoch from coalesce(${last.createdAt}, ${chats_members.joinedAt})) * 1000)::bigint`;
  const pinned = sql<boolean>`(${chats_members.pinnedAt} is not null)`;
  const isRequests = filter === "requests";
  const isArchived: AnyColumn = chats_members.archivedAt;
  const unread = unreadCounts(db, viewerId);
  const after = parseCursor(cursor);
  const pattern = search ? likeOf(search) : null;

  const query = db
    .select({
      at,
      conversation: chats_conversations,
      member: chats_members,
    })
    .from(chats_members)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_members.conversationId),
    )
    .leftJoin(
      core_users,
      and(
        eq(chats_conversations.kind, "direct"),
        sql`${core_users.id} = ${peerOf(viewerId)}`,
      ),
    )
    .leftJoinLateral(last, sql`true`)
    .$dynamic();
  if (filter === "unread") query.leftJoinLateral(unread, sql`true`);

  const rows = await query
    .where(
      and(
        isMine(viewerId),
        isRequests ? isIncomingRequest(viewerId) : isInInbox(viewerId),
        isRequests
          ? undefined
          : filter === "archived"
            ? isNotNull(isArchived)
            : // A search looks everywhere, so nothing seems lost.
              pattern
              ? undefined
              : isNull(isArchived),
        filter === "groups" ? eq(chats_conversations.kind, "group") : undefined,
        filter === "unread"
          ? or(eq(chats_members.markedUnread, true), gt(unread.total, 0))
          : undefined,
        pattern
          ? or(
              sql`${chats_conversations.name} ilike ${pattern}`,
              sql`${core_users.name} ilike ${pattern}`,
              sql`${core_users.nameCode} ilike ${pattern}`,
            )
          : undefined,
        after
          ? sql`(${pinned}, ${at}, ${chats_conversations.id}) < (${after.isPinned}::boolean, ${after.at}::bigint, ${after.id}::int)`
          : undefined,
      ),
    )
    .orderBy(desc(pinned), desc(at), desc(chats_conversations.id))
    .limit(INBOX_PAGE_SIZE + 1);
  const page = rows.slice(0, INBOX_PAGE_SIZE);
  const end = page.at(-1);

  return {
    nextCursor:
      end && rows.length > page.length
        ? `${end.member.pinnedAt ? "1" : "0"}.${end.at}.${String(end.conversation.id)}`
        : null,
    rows: page.map(({ conversation, member }) => ({ conversation, member })),
  };
};

/** Not muted: neither for a while nor by the conversation's own setting. */
export const isAudible = (): SQL =>
  allOf(
    or(
      isNull(chats_members.mutedUntil),
      lte(chats_members.mutedUntil, new Date()),
    ),
    sql`${chats_members.notificationMode} is distinct from 'none'`,
  );
