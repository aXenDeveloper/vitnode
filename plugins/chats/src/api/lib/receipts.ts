import type { Context } from "hono";

import { and, desc, eq, lte, ne, sql } from "drizzle-orm";

import type { Receipt } from "@/contract/conversations";

import { chats_members } from "@/database/conversations";
import { chats_messages } from "@/database/messages";

import type { Access } from "./access";
import type { Db } from "./viewer";

import { loadMemberIds, visibleMessages } from "./access";
import { statusFor, sharesReceipts } from "./policy";
import { newEventId, publishConversation, publishTo } from "./publish";
import { loadPreferences } from "./settings";

/**
 * Who of `memberIds` exchanges receipts with the viewer: both share them and
 * neither blocks nor ignores the other. Nobody in the global chat, and nobody
 * before a request was accepted.
 */
const sharingMembers = async (
  db: Db,
  { conversation, preferences, relations, settings, viewer }: Access,
  memberIds: readonly number[],
): Promise<Set<number>> => {
  const status = statusFor(conversation, viewer.id);
  if (
    conversation.kind === "global" ||
    status === "request" ||
    status === "declined" ||
    !preferences.shareReceipts
  ) {
    return new Set();
  }
  const others = memberIds.filter(id => id !== viewer.id);
  const choices = await loadPreferences(db, settings, others);

  return new Set(
    others.filter(id =>
      sharesReceipts({
        isGlobal: false,
        isHidden:
          relations.blocked.has(id) ||
          relations.ignored.has(id) ||
          relations.ignoredBy.has(id),
        peerShares: choices.get(id)?.shareReceipts ?? false,
        viewerShares: preferences.shareReceipts,
      }),
    ),
  );
};

/** How far the others got, only from those who share it with this viewer. */
export const loadReceipts = async (
  db: Db,
  access: Access,
): Promise<Receipt[]> => {
  const { conversation, preferences, viewer } = access;
  if (conversation.kind === "global" || !preferences.shareReceipts) return [];
  const rows = await db
    .select({
      deliveredSequence: chats_members.lastDeliveredSequence,
      readSequence: chats_members.lastReadSequence,
      userId: chats_members.userId,
    })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, conversation.id),
        eq(chats_members.state, "active"),
        ne(chats_members.userId, viewer.id),
      ),
    );
  const sharing = await sharingMembers(
    db,
    access,
    rows.map(row => row.userId),
  );

  return rows
    .filter(row => sharing.has(row.userId))
    .map(row => ({
      ...row,
      deliveredSequence: Math.max(row.deliveredSequence, row.readSequence),
    }));
};

/** The newest message at or below `sequence` the viewer can see, or 0. */
const clampToVisible = async (
  db: Db,
  { conversation, viewer }: Access,
  sequence: number,
): Promise<number> => {
  const [row] = await db
    .select({ sequence: chats_messages.sequence })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.conversationId, conversation.id),
        lte(chats_messages.sequence, sequence),
        visibleMessages(db, viewer.id),
      ),
    )
    .orderBy(desc(chats_messages.sequence))
    .limit(1);

  return row?.sequence ?? 0;
};

/**
 * Moves the viewer's delivered and read positions forward, never back and never
 * past what they can see. Reading also clears "Mark unread". Tells those they
 * share receipts with, and their own other tabs. Returns how far they have read.
 */
export const acknowledge = async (
  c: Context,
  db: Db,
  access: Access,
  positions: { deliveredSequence?: number; readSequence?: number },
): Promise<number> => {
  const { conversation, member, viewer } = access;
  const read =
    positions.readSequence === undefined
      ? 0
      : await clampToVisible(db, access, positions.readSequence);
  const delivered = Math.max(
    read,
    positions.deliveredSequence === undefined
      ? 0
      : await clampToVisible(db, access, positions.deliveredSequence),
  );
  const isReading = positions.readSequence !== undefined;
  if (
    read <= member.lastReadSequence &&
    delivered <= member.lastDeliveredSequence &&
    !(isReading && member.markedUnread)
  ) {
    return member.lastReadSequence;
  }
  const [after] = await db
    .update(chats_members)
    .set({
      lastDeliveredSequence: sql`greatest(${chats_members.lastDeliveredSequence}, ${delivered}::int)`,
      lastReadSequence: sql`greatest(${chats_members.lastReadSequence}, ${read}::int)`,
      ...(isReading && { markedUnread: false }),
    })
    .where(
      and(eq(chats_members.id, member.id), eq(chats_members.state, "active")),
    )
    .returning({
      deliveredSequence: chats_members.lastDeliveredSequence,
      readSequence: chats_members.lastReadSequence,
    });
  if (!after) return member.lastReadSequence;

  if (conversation.kind === "global") {
    if (isReading) publishConversation(c, [viewer.id], conversation.id);

    return after.readSequence;
  }
  const sharing = await sharingMembers(
    db,
    access,
    await loadMemberIds(db, conversation.id),
  );
  publishTo(c, [...sharing, viewer.id], {
    ...after,
    conversationId: conversation.id,
    eventId: newEventId(),
    type: "receipt",
    userId: viewer.id,
  });

  return after.readSequence;
};
