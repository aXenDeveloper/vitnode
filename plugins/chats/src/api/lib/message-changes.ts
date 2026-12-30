import type { Context } from "hono";

import { isSingleEmoji } from "@vitnode/api/lib/emoji-icon";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, count, eq, gt } from "drizzle-orm";

import type { ChatReaction } from "@/contract/messages";

import { chatsMessageDeletedEvent } from "@/api/event-definitions";
import { MAX_PINS_PER_CONVERSATION } from "@/contract/values";
import {
  chats_files,
  chats_hidden,
  chats_messages,
  chats_pins,
  chats_reactions,
} from "@/database/messages";
import { manifest } from "@/manifest.gen";
import { roleSettings } from "@/role-settings";

import type { Access } from "./access";
import type { Actor, Db } from "./viewer";

import { assertCanWrite, findWriteBlock, loadAccess } from "./access";
import { cancelAiRuns, dropDerivedAi } from "./ai/invalidate";
import { isBodyEmpty } from "./body";
import { deliverChange } from "./deliver";
import { eraseMessages } from "./erase-messages";
import { refuse } from "./errors";
import { findAnyMessage, findVisibleMessage } from "./history";
import { MESSAGE_COLUMNS, type MessageRow } from "./message-row";
import { canModerateGlobal } from "./moderators";
import { newEventId, publishTo } from "./publish";
import { contextOn } from "./request-context";
import { holdForWrite } from "./send";
import { canPinHere } from "./serialize-conversations";
import { editableUntilOf, loadReactions } from "./serialize-messages";
import {
  applyMentions,
  bumpMutation,
  prepareBody,
  stampReplies,
  storeMentions,
} from "./write-message";

const MINUTE_MS = 60_000;
const MAX_DISTINCT_REACTIONS = 20;
const MAX_REACTIONS_PER_MINUTE = 60;

export interface MessageRef {
  conversationId: number;
  messageId: number;
}

const stamp = async (
  tx: Db,
  { conversationId, messageId }: MessageRef,
): Promise<void> => {
  const mutation = await bumpMutation(tx, conversationId);
  await tx
    .update(chats_messages)
    .set({ mutation })
    .where(eq(chats_messages.id, messageId));
};

/** A message that still says something and that a member wrote. */
const findLiving = async (
  tx: Db,
  access: Access,
  messageId: number,
): Promise<MessageRow> => {
  const row = await findVisibleMessage(tx, access, messageId);

  return row.deletedAt || row.system ? refuse("not_found") : row;
};

/** Changes the viewer's own message, inside their edit window and from the version they saw. */
export const editMessage = async (
  c: Context,
  viewer: Actor,
  ref: MessageRef,
  input: { body: unknown; version: number },
): Promise<MessageRow> => {
  const { conversationId, messageId } = ref;
  const { clean, needsReview } = await prepareBody(c, viewer, input.body);
  const row = await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    const access = await holdForWrite(scoped, tx, { conversationId, viewer });
    const current = await findLiving(tx, access, messageId);
    if (current.senderId !== viewer.id || current.isForwarded) {
      refuse("not_allowed");
    }
    await assertCanWrite(scoped, tx, access);
    const minutes = await getRoleSetting(
      scoped,
      roleSettings.messages.edit_minutes,
      viewer,
    );
    if (!editableUntilOf(current, viewer.id, minutes)) {
      refuse("edit_window_closed");
    }
    if (current.version !== input.version) refuse("conflict");
    if (needsReview && access.conversation.kind === "global") {
      refuse("blocked_words");
    }
    if (isBodyEmpty(clean.body) && !current.context) {
      const [file] = await tx
        .select({ id: chats_files.id })
        .from(chats_files)
        .where(eq(chats_files.messageId, messageId))
        .limit(1);
      if (!file) refuse("invalid_content");
    }
    const next = await applyMentions(scoped, tx, access, clean);
    const mutation = await bumpMutation(tx, conversationId);
    const [edited] = await tx
      .update(chats_messages)
      .set({
        body: next.body,
        editedAt: new Date(),
        mentionsAll: next.mentionsAll,
        mutation,
        text: next.text,
        version: current.version + 1,
      })
      .where(eq(chats_messages.id, messageId))
      .returning(MESSAGE_COLUMNS);
    await stampReplies(tx, { conversationId, ids: [messageId], mutation });
    await storeMentions(tx, messageId, viewer.id, next.mentionIds);
    await dropDerivedAi(tx, { conversationId, messageIds: [messageId] });

    return edited;
  });
  cancelAiRuns(conversationId, [messageId]);
  await deliverChange(c, { conversationId, isNew: false, row });

  return row;
};

/**
 * Deletes a message for everyone, leaving only its place: the viewer's own at
 * any time, somebody else's only as a moderator of the global chat, with a
 * reason that goes to the moderators' log. Deleting it twice changes nothing.
 */
export const deleteMessage = async (
  c: Context,
  viewer: Actor,
  { conversationId, messageId }: MessageRef,
  reason: string | undefined,
): Promise<void> => {
  const ids = await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    const access = await loadAccess(scoped, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    const isModerator =
      access.conversation.kind === "global" &&
      (await canModerateGlobal(scoped, viewer, "can_remove"));
    // Whom a moderator blocked or what they hid is out of their sight, not of their reach.
    const row = isModerator
      ? await findAnyMessage(tx, { conversationId, messageId })
      : await findVisibleMessage(tx, access, messageId);
    const isOwn = row.senderId === viewer.id;
    if (row.system || !(isOwn || isModerator)) refuse("not_allowed");
    if (row.deletedAt) return [];
    if (!isOwn && !reason) refuse("invalid_content");
    const erased = await eraseMessages(c, tx, {
      actorId: viewer.id,
      conversationId,
      messageIds: [messageId],
    });
    if (!isOwn && erased.length > 0) {
      await c.get("audit").record(
        {
          action: "message.removed",
          area: "moderator",
          metadata: { reason, senderId: row.senderId },
          pluginId: manifest.id,
          target: { id: messageId, type: "message" },
        },
        { tx },
      );
    }

    return erased;
  });
  if (ids.length === 0) return;
  cancelAiRuns(conversationId, ids);
  await deliverChange(c, { actorId: viewer.id, conversationId, isNew: false });
  await c.get("events").emit(chatsMessageDeletedEvent, {
    actorId: viewer.id,
    conversationId,
    messageId,
  });
};

/** Hides one message from the viewer only, on all of their devices. Nobody else learns of it. */
export const hideMessage = async (
  c: Context,
  viewer: Actor,
  { conversationId, messageId }: MessageRef,
): Promise<void> => {
  const db = c.get("db");
  const access = await loadAccess(c, db, { conversationId, viewer });
  await findVisibleMessage(db, access, messageId);
  await db
    .insert(chats_hidden)
    .values({ messageId, userId: viewer.id })
    .onConflictDoNothing();
  publishTo(c, [viewer.id], {
    conversationId,
    eventId: newEventId(),
    mutation: access.conversation.mutation,
    type: "messages",
  });
};

/** Adds or takes back one reaction of the viewer. Repeating it changes nothing. */
export const setReaction = async (
  c: Context,
  viewer: Actor,
  ref: MessageRef,
  { emoji, isOn }: { emoji: string; isOn: boolean },
): Promise<ChatReaction[]> => {
  const { conversationId, messageId } = ref;
  if (isOn && !isSingleEmoji(emoji)) refuse("invalid_content");
  const { hasChanged, reactions } = await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    const access = await holdForWrite(scoped, tx, { conversationId, viewer });
    await findLiving(tx, access, messageId);
    // Taking one back is always fine; adding one is taking part.
    if (isOn) await assertCanWrite(scoped, tx, access);
    const isMine = and(
      eq(chats_reactions.messageId, messageId),
      eq(chats_reactions.userId, viewer.id),
      eq(chats_reactions.emoji, emoji),
    );
    let changed: unknown[];
    if (isOn) {
      const used = await tx
        .selectDistinct({ emoji: chats_reactions.emoji })
        .from(chats_reactions)
        .where(eq(chats_reactions.messageId, messageId));
      if (
        used.length >= MAX_DISTINCT_REACTIONS &&
        !used.some(row => row.emoji === emoji)
      ) {
        refuse("conflict", { limit: MAX_DISTINCT_REACTIONS });
      }
      const [recent] = await tx
        .select({ value: count() })
        .from(chats_reactions)
        .where(
          and(
            eq(chats_reactions.userId, viewer.id),
            gt(chats_reactions.createdAt, new Date(Date.now() - MINUTE_MS)),
          ),
        );
      if ((recent?.value ?? 0) >= MAX_REACTIONS_PER_MINUTE) {
        refuse("rate_limited", { limit: MAX_REACTIONS_PER_MINUTE });
      }
      changed = await tx
        .insert(chats_reactions)
        .values({ createdAt: new Date(), emoji, messageId, userId: viewer.id })
        .onConflictDoNothing()
        .returning({ emoji: chats_reactions.emoji });
    } else {
      changed = await tx
        .delete(chats_reactions)
        .where(isMine)
        .returning({ emoji: chats_reactions.emoji });
    }
    if (changed.length > 0) await stamp(tx, ref);
    const byMessage = await loadReactions(tx, access, [messageId]);

    return {
      hasChanged: changed.length > 0,
      reactions: byMessage.get(messageId) ?? [],
    };
  });
  if (hasChanged) {
    await deliverChange(c, {
      actorId: viewer.id,
      conversationId,
      isNew: false,
    });
  }

  return reactions;
};

const assertCanPin = async (
  scoped: Context,
  tx: Db,
  access: Access,
): Promise<void> => {
  if (!(await canPinHere(scoped, access))) refuse("not_allowed");
  if (access.conversation.kind !== "global") {
    await assertCanWrite(scoped, tx, access);

    return;
  }
  // A read-only global chat is just what moderators pin notices in.
  const block = await findWriteBlock(scoped, tx, access);
  if (block === "restricted" || block === "not_allowed") refuse(block);
};

/** Pins or unpins a message for everyone here. In the global chat it goes to the moderators' log. */
export const setPinned = async (
  c: Context,
  viewer: Actor,
  ref: MessageRef,
  isPinned: boolean,
): Promise<void> => {
  const { conversationId, messageId } = ref;
  const hasChanged = await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    const access = await holdForWrite(scoped, tx, { conversationId, viewer });
    await assertCanPin(scoped, tx, access);
    await findLiving(tx, access, messageId);
    const pins = await tx
      .select({ messageId: chats_pins.messageId })
      .from(chats_pins)
      .where(eq(chats_pins.conversationId, conversationId));
    if (pins.some(pin => pin.messageId === messageId) === isPinned) {
      return false;
    }
    if (isPinned) {
      if (pins.length >= MAX_PINS_PER_CONVERSATION) {
        refuse("too_many_pins", { limit: MAX_PINS_PER_CONVERSATION });
      }
      await tx
        .insert(chats_pins)
        .values({ conversationId, messageId, pinnedById: viewer.id });
    } else {
      await tx.delete(chats_pins).where(eq(chats_pins.messageId, messageId));
    }
    await stamp(tx, ref);
    if (access.conversation.kind === "global") {
      await c.get("audit").record(
        {
          action: isPinned ? "message.pinned" : "message.unpinned",
          area: "moderator",
          pluginId: manifest.id,
          target: { id: messageId, type: "message" },
        },
        { tx },
      );
    }

    return true;
  });
  if (hasChanged) {
    await deliverChange(c, {
      actorId: viewer.id,
      conversationId,
      isNew: false,
    });
  }
};
