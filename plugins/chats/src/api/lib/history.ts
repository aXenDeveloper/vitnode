import {
  and,
  asc,
  between,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  type SQL,
} from "drizzle-orm";

import { chats_hidden, chats_messages } from "@/database/messages";

import type { Access } from "./access";
import type { Db } from "./viewer";

import { hiddenAuthors, visibleMessages } from "./access";
import { refuse } from "./errors";
import { MESSAGE_COLUMNS, type MessageRow } from "./message-row";
import { allOf } from "./where";

/** Changes one answer lists; with more, reading the pages again is cheaper. */
const MAX_CHANGES = 100;
/** Messages an answer names as gone, for each reason; past it, reading the pages again is cheaper. */
const MAX_REMOVED = 1000;

/** Every message of the conversation this viewer can see. */
const inSight = (db: Db, { conversation, viewer }: Access): SQL =>
  allOf(
    eq(chats_messages.conversationId, conversation.id),
    visibleMessages(db, viewer.id),
  );

/** One message the viewer can see here, or 404: the same for a hidden and an unknown one. */
export const findVisibleMessage = async (
  db: Db,
  access: Access,
  messageId: number,
): Promise<MessageRow> => {
  const [row] = await db
    .select(MESSAGE_COLUMNS)
    .from(chats_messages)
    .where(and(eq(chats_messages.id, messageId), inSight(db, access)))
    .limit(1);

  return row ?? refuse("not_found");
};

/** A message whether or not the viewer can see it. Only for moderators of the conversation. */
export const findAnyMessage = async (
  db: Db,
  { conversationId, messageId }: { conversationId: number; messageId: number },
): Promise<MessageRow> => {
  const [row] = await db
    .select(MESSAGE_COLUMNS)
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.id, messageId),
        eq(chats_messages.conversationId, conversationId),
      ),
    )
    .limit(1);

  return row ?? refuse("not_found");
};

export interface HistoryPage {
  hasAfter: boolean;
  hasBefore: boolean;
  /** Oldest first. */
  rows: MessageRow[];
}

/** A page before, after or around a sequence, or the newest one. Visibility comes before paging. */
export const loadHistory = async (
  db: Db,
  access: Access,
  {
    after,
    around,
    before,
    limit,
  }: { after?: number; around?: number; before?: number; limit: number },
): Promise<HistoryPage> => {
  const older = async (bound: SQL | undefined, size: number) => {
    const rows = await db
      .select(MESSAGE_COLUMNS)
      .from(chats_messages)
      .where(and(inSight(db, access), bound))
      .orderBy(desc(chats_messages.sequence))
      .limit(size + 1);

    return { hasMore: rows.length > size, rows: rows.slice(0, size).reverse() };
  };
  const newer = async (bound: SQL, size: number) => {
    const rows = await db
      .select(MESSAGE_COLUMNS)
      .from(chats_messages)
      .where(and(inSight(db, access), bound))
      .orderBy(asc(chats_messages.sequence))
      .limit(size + 1);

    return { hasMore: rows.length > size, rows: rows.slice(0, size) };
  };

  if (after !== undefined) {
    const [page, previous] = await Promise.all([
      newer(gt(chats_messages.sequence, after), limit),
      older(lte(chats_messages.sequence, after), 0),
    ]);

    return {
      hasAfter: page.hasMore,
      hasBefore: previous.hasMore,
      rows: page.rows,
    };
  }
  if (around !== undefined) {
    const half = Math.ceil(limit / 2);
    const [head, tail] = await Promise.all([
      older(lt(chats_messages.sequence, around), half),
      newer(gte(chats_messages.sequence, around), limit - half),
    ]);

    return {
      hasAfter: tail.hasMore,
      hasBefore: head.hasMore,
      rows: [...head.rows, ...tail.rows],
    };
  }
  const page = await older(
    before === undefined ? undefined : lt(chats_messages.sequence, before),
    limit,
  );
  const next =
    before === undefined
      ? { hasMore: false }
      : await newer(gte(chats_messages.sequence, before), 0);

  return { hasAfter: next.hasMore, hasBefore: page.hasMore, rows: page.rows };
};

/**
 * What changed after the counter `since`, for a browser that already holds
 * pages. Also names every message between the sequences `from` and `to`, the
 * ones it shows or quotes, that the viewer hid or a block hides, so a window
 * opened earlier lets go of them, and the oldest message still kept: the
 * cleanup of old messages leaves no row behind to report.
 */
export const loadChanges = async (
  db: Db,
  access: Access,
  { from, since, to }: { from: number; since: number; to: number },
): Promise<{
  keptFrom: number;
  mutation: number;
  removedIds: number[];
  reset: boolean;
  rows: MessageRow[];
}> => {
  const { conversation, viewer } = access;
  const hiddenIds = [...hiddenAuthors(access)];
  // From before the rows were read: one that changed since is only read twice.
  const { mutation } = conversation;
  const reset = {
    keptFrom: 0,
    mutation,
    removedIds: [],
    reset: true,
    rows: [],
  };
  if (since > mutation) return reset;
  const rows = await db
    .select(MESSAGE_COLUMNS)
    .from(chats_messages)
    .where(and(inSight(db, access), gt(chats_messages.mutation, since)))
    .orderBy(asc(chats_messages.mutation))
    .limit(MAX_CHANGES + 1);
  if (rows.length > MAX_CHANGES) return reset;
  const isHeld = and(
    eq(chats_messages.conversationId, conversation.id),
    between(chats_messages.sequence, from, to),
  );
  const [hidden, blocked, [oldest]] = await Promise.all([
    db
      .select({ id: chats_hidden.messageId })
      .from(chats_hidden)
      .innerJoin(chats_messages, eq(chats_messages.id, chats_hidden.messageId))
      .where(and(eq(chats_hidden.userId, viewer.id), isHeld))
      .limit(MAX_REMOVED + 1),
    hiddenIds.length === 0
      ? []
      : db
          .select({ id: chats_messages.id })
          .from(chats_messages)
          .where(and(isHeld, inArray(chats_messages.senderId, hiddenIds)))
          .limit(MAX_REMOVED + 1),
    db
      .select({ sequence: chats_messages.sequence })
      .from(chats_messages)
      .where(eq(chats_messages.conversationId, conversation.id))
      .orderBy(asc(chats_messages.sequence))
      .limit(1),
  ]);
  if (hidden.length > MAX_REMOVED || blocked.length > MAX_REMOVED) return reset;

  return {
    keptFrom: oldest?.sequence ?? conversation.lastSequence + 1,
    mutation,
    removedIds: [...new Set([...hidden, ...blocked].map(row => row.id))],
    reset: false,
    rows: rows.toSorted((a, b) => a.sequence - b.sequence),
  };
};
