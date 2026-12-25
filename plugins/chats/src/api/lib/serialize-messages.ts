import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import type {
  ChatMessage,
  ChatPeople,
  ChatReaction,
} from "@/contract/messages";

import {
  chats_files,
  chats_mentions,
  chats_messages,
  chats_pins,
  chats_reactions,
} from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { Access } from "./access";
import type { ChatFileRow } from "./files";
import type { MessageRow } from "./message-row";
import type { Db } from "./viewer";

import { hiddenAuthors, visibleMessages } from "./access";
import { previewOf } from "./body";
import { contextKey, resolveContentCards } from "./content-context";
import { toChatFile } from "./files";
import { loadPeople } from "./people";

const MINUTE_MS = 60_000;
const FAR_FUTURE = "9999-12-31T00:00:00.000Z";
const REPLY_PREVIEW_MAX = 120;

/** Until when `row` can be edited by its reader, or `null`. The server checks again on the edit. */
export const editableUntilOf = (
  row: Pick<
    MessageRow,
    "createdAt" | "deletedAt" | "isForwarded" | "senderId" | "system"
  >,
  viewerId: number,
  editMinutes: null | number,
): null | string => {
  if (row.senderId !== viewerId || row.deletedAt || row.system) return null;
  // Someone else may have written it: an edit would put words in their mouth.
  if (row.isForwarded) return null;
  if (editMinutes === null) return FAR_FUTURE;
  const until = new Date(row.createdAt.getTime() + editMinutes * MINUTE_MS);

  return until > new Date() ? until.toISOString() : null;
};

/** Reactions by message, without the ones a block hides. */
export const loadReactions = async (
  db: Db,
  access: Pick<Access, "conversation" | "relations" | "viewer">,
  messageIds: readonly number[],
): Promise<Map<number, ChatReaction[]>> => {
  const { viewer } = access;
  const hidden = hiddenAuthors(access);
  const byMessage = new Map<number, ChatReaction[]>();
  if (messageIds.length === 0) return byMessage;
  const rows = await db
    .select({
      emoji: chats_reactions.emoji,
      messageId: chats_reactions.messageId,
      userId: chats_reactions.userId,
    })
    .from(chats_reactions)
    .where(inArray(chats_reactions.messageId, [...messageIds]))
    .orderBy(asc(chats_reactions.createdAt), asc(chats_reactions.userId));
  for (const row of rows) {
    if (hidden.has(row.userId)) continue;
    const list = byMessage.get(row.messageId) ?? [];
    byMessage.set(row.messageId, list);
    let reaction = list.find(item => item.emoji === row.emoji);
    if (!reaction) {
      reaction = { count: 0, emoji: row.emoji, mine: false };
      list.push(reaction);
    }
    reaction.count += 1;
    reaction.mine ||= row.userId === viewer.id;
  }

  return byMessage;
};

const loadReplyTargets = async (
  db: Db,
  { conversation, viewer }: Access,
  ids: readonly number[],
) =>
  ids.length === 0
    ? []
    : await db
        .select({
          body: chats_messages.body,
          id: chats_messages.id,
          senderId: chats_messages.senderId,
          sequence: chats_messages.sequence,
        })
        .from(chats_messages)
        .where(
          and(
            inArray(chats_messages.id, [...ids]),
            eq(chats_messages.conversationId, conversation.id),
            isNull(chats_messages.deletedAt),
            isNull(chats_messages.system),
            visibleMessages(db, viewer.id),
          ),
        );

/**
 * Messages as one reader sees them: their own reactions, quotes, edit window
 * and page cards. Everything is read in batches, a fixed number of queries for
 * any number of rows. Pass only rows selected with `visibleMessages`; those a
 * block hides are dropped regardless.
 */
export const toMessages = async (
  c: Context,
  db: Db,
  access: Access,
  rows: readonly MessageRow[],
): Promise<{ messages: ChatMessage[]; people: ChatPeople }> => {
  const { relations, viewer } = access;
  const hidden = hiddenAuthors(access);
  const seen = rows.filter(
    row => row.senderId === null || !hidden.has(row.senderId),
  );
  if (seen.length === 0) return { messages: [], people: {} };
  const ids = seen.map(row => row.id);
  const [reactions, files, pins, mentions, replies, cards, editMinutes] =
    await Promise.all([
      loadReactions(db, access, ids),
      db
        .select()
        .from(chats_files)
        .where(inArray(chats_files.messageId, ids))
        .orderBy(asc(chats_files.position), asc(chats_files.id)),
      db
        .select({ id: chats_pins.messageId })
        .from(chats_pins)
        .where(inArray(chats_pins.messageId, ids)),
      db
        .select({ id: chats_mentions.messageId })
        .from(chats_mentions)
        .where(
          and(
            inArray(chats_mentions.messageId, ids),
            eq(chats_mentions.userId, viewer.id),
          ),
        ),
      loadReplyTargets(db, access, [
        ...new Set(
          seen.flatMap(row =>
            row.replyToId === null || row.deletedAt ? [] : [row.replyToId],
          ),
        ),
      ]),
      resolveContentCards(
        c,
        viewer,
        seen.flatMap(row =>
          row.context && !row.deletedAt ? [row.context] : [],
        ),
      ),
      getRoleSetting(c, roleSettings.messages.edit_minutes, viewer),
    ]);
  const filesOf = Map.groupBy(files, (file: ChatFileRow) => file.messageId);
  const pinned = new Set(pins.map(row => row.id));
  const mentioning = new Set(mentions.map(row => row.id));
  const replyById = new Map(replies.map(row => [row.id, row]));
  const isShared = access.conversation.kind !== "direct";

  const replyOf = (row: MessageRow): ChatMessage["replyTo"] => {
    if (row.replyToId === null || row.deletedAt) return null;
    const target = replyById.get(row.replyToId);
    const isIgnored =
      isShared &&
      target?.senderId !== undefined &&
      target.senderId !== null &&
      relations.ignored.has(target.senderId);
    if (!target || isIgnored) return { state: "unavailable" };

    return {
      id: target.id,
      preview: previewOf(target.body, REPLY_PREVIEW_MAX),
      senderId: target.senderId,
      sequence: target.sequence,
      state: "available",
    };
  };

  const messages = seen.map((row): ChatMessage => {
    const isDeleted = row.deletedAt !== null;
    const isMine = row.senderId === viewer.id;

    return {
      body: row.body,
      clientId: isMine ? row.clientId : null,
      context:
        row.context && !isDeleted
          ? (cards.get(contextKey(row.context)) ?? { available: false })
          : null,
      conversationId: row.conversationId,
      createdAt: row.createdAt.toISOString(),
      editableUntil: editableUntilOf(row, viewer.id, editMinutes),
      editedAt: isDeleted ? null : (row.editedAt?.toISOString() ?? null),
      files: isDeleted ? [] : (filesOf.get(row.id) ?? []).map(toChatFile),
      id: row.id,
      isDeleted,
      isForwarded: row.isForwarded,
      isIgnored: row.senderId !== null && relations.ignored.has(row.senderId),
      isPinned: pinned.has(row.id),
      mentionsMe:
        !isDeleted && !isMine && (row.mentionsAll || mentioning.has(row.id)),
      reactions: isDeleted ? [] : (reactions.get(row.id) ?? []),
      replyTo: replyOf(row),
      senderId: row.senderId,
      sequence: row.sequence,
      system: row.system,
      version: row.version,
    };
  });
  const people = await loadPeople(
    c,
    messages.flatMap(message => [
      message.senderId,
      message.replyTo?.state === "available" ? message.replyTo.senderId : null,
      message.system?.actorId,
      message.system?.targetId,
    ]),
  );

  return { messages, people };
};
