import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { mentionPolicyOf } from "@vitnode/api/lib/mentions/policy";
import { filterRichText } from "@vitnode/api/lib/moderation/spam/matcher";
import { loadCompiledWordFilters } from "@vitnode/api/lib/moderation/spam/settings";
import { skipsWordFilter } from "@vitnode/api/lib/moderation/spam/trust";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";

import type {
  ContentReference,
  SendMessageInput,
  SystemEvent,
} from "@/contract/messages";

import { chats_conversations, chats_members } from "@/database/conversations";
import { chats_mentions, chats_messages } from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { Access } from "./access";
import type { Actor, Db } from "./viewer";

import { visibleMessages } from "./access";
import { unarchive } from "./alerts";
import {
  bodyText,
  type CleanBody,
  cleanBody,
  isBodyEmpty,
  resolveMentions,
} from "./body";
import { contextKey, resolveContentCards } from "./content-context";
import { refuse } from "./errors";
import { assertCanAttach, claimFiles } from "./files";
import { MESSAGE_COLUMNS, type MessageRow } from "./message-row";
import { canModerateGlobal } from "./moderators";

const MINUTE_MS = 60_000;
/** Mentions one message stores, for roles without a limit. */
const MAX_MENTIONS = 50;

/** A message that passed every check that needs no conversation. */
export interface Draft {
  clean: CleanBody;
  clientId: string;
  context: ContentReference | null;
  fileIds: number[];
  /** A word filter wants a person to look first, and chats have no queue for that. */
  needsReview: boolean;
  replyToId: null | number;
}

/** Cleans a body, checks its length for the sender's roles and runs the site's word filter over it. */
export const prepareBody = async (
  c: Context,
  viewer: Actor,
  input: unknown,
): Promise<Pick<Draft, "clean" | "needsReview">> => {
  const maxLength = await getRoleSetting(
    c,
    roleSettings.messages.max_length,
    viewer,
  );
  const clean = cleanBody(input, {
    maxLength: maxLength ?? Number.POSITIVE_INFINITY,
  });
  if (await skipsWordFilter(c, viewer)) return { clean, needsReview: false };
  const { hits, value } = filterRichText(
    clean.body,
    await loadCompiledWordFilters(c),
  );
  if (hits.some(hit => hit.action === "reject")) refuse("blocked_words");

  return {
    clean: { ...clean, body: value, text: bodyText(value) },
    needsReview: hits.some(hit => hit.action === "moderate"),
  };
};

/** Everything about a new message that can be checked before its transaction. */
export const prepareDraft = async (
  c: Context,
  viewer: Actor,
  input: SendMessageInput,
): Promise<Draft> => {
  const body = await prepareBody(c, viewer, input.body);
  const context = input.context ?? null;
  const fileIds = [...new Set(input.fileIds ?? [])];
  if (isBodyEmpty(body.clean.body) && !context && fileIds.length === 0) {
    refuse("invalid_content");
  }
  if (context) {
    const cards = await resolveContentCards(c, viewer, [context]);
    if (!cards.get(contextKey(context))?.available) refuse("not_found");
  }

  return {
    ...body,
    clientId: input.clientId,
    context,
    fileIds,
    replyToId: input.replyToId ?? null,
  };
};

/**
 * One member's sends run one after another, so two at once cannot both pass
 * the rate limit or store the same `clientId` twice. Take it right after
 * `lockContentAuthorStanding`, before every other chats lock.
 */
export const holdSends = async (tx: Db, userId: number): Promise<void> => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`chats:send:${userId}`}))`,
  );
};

/** The message an earlier send with this `clientId` made, or `null`. */
export const findReplay = async (
  tx: Db,
  {
    clientId,
    conversationId,
    senderId,
  }: { clientId: string; conversationId: number; senderId: number },
): Promise<MessageRow | null> => {
  const [row] = await tx
    .select(MESSAGE_COLUMNS)
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.conversationId, conversationId),
        eq(chats_messages.senderId, senderId),
        eq(chats_messages.clientId, clientId),
      ),
    )
    .limit(1);

  return row ?? null;
};

/** Refuses with `rate_limited` above the role's messages in the last minute, everywhere together. */
const assertRate = async (
  scoped: Context,
  tx: Db,
  viewer: Actor,
): Promise<void> => {
  const max = await getRoleSetting(
    scoped,
    roleSettings.messages.per_minute,
    viewer,
  );
  if (max === null) return;
  const recent = await tx
    .select({ createdAt: chats_messages.createdAt })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.senderId, viewer.id),
        gt(chats_messages.createdAt, new Date(Date.now() - MINUTE_MS)),
        isNull(chats_messages.system),
      ),
    )
    .orderBy(asc(chats_messages.createdAt));
  if (recent.length < max) return;
  const freeing = recent[recent.length - max];
  refuse("rate_limited", {
    limit: max,
    ...(freeing && {
      retryAt: new Date(freeing.createdAt.getTime() + MINUTE_MS),
    }),
  });
};

const assertSlowMode = async (
  scoped: Context,
  tx: Db,
  { conversation, settings, viewer }: Access,
): Promise<void> => {
  const seconds = settings.globalSlowModeSeconds;
  if (conversation.kind !== "global" || seconds === 0) return;
  if (await canModerateGlobal(scoped, viewer, "can_remove")) return;
  const [last] = await tx
    .select({ createdAt: chats_messages.createdAt })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.conversationId, conversation.id),
        eq(chats_messages.senderId, viewer.id),
        gt(chats_messages.createdAt, new Date(Date.now() - seconds * 1000)),
      ),
    )
    .orderBy(desc(chats_messages.createdAt))
    .limit(1);
  if (!last) return;
  refuse("slow_mode", {
    limit: seconds,
    retryAt: new Date(last.createdAt.getTime() + seconds * 1000),
  });
};

/**
 * Turns the draft's mention nodes into real mentions of people who are here,
 * under their current names, within what the author's roles allow. All others
 * become plain text.
 */
export const applyMentions = async (
  scoped: Context,
  tx: Db,
  { conversation, peerId, relations, viewer }: Access,
  clean: CleanBody,
): Promise<CleanBody> => {
  if (clean.mentionIds.length === 0 && !clean.mentionsAll) return clean;
  const isDirect = conversation.kind === "direct";
  const [policy, mentionAll] = await Promise.all([
    mentionPolicyOf(scoped, viewer),
    !isDirect && clean.mentionsAll
      ? getRoleSetting(scoped, roleSettings.global.mention_all, viewer)
      : false,
  ]);
  const max = Math.min(policy.maxPerItem ?? MAX_MENTIONS, MAX_MENTIONS);
  const asked = clean.mentionIds.filter(id => !relations.blocked.has(id));
  const candidates = isDirect
    ? asked.filter(id => id === peerId || id === viewer.id)
    : policy.canMention
      ? asked.slice(0, 200)
      : [];
  const rows =
    candidates.length === 0
      ? []
      : await tx
          .select({
            id: core_users.id,
            name: core_users.name,
            nameCode: core_users.nameCode,
          })
          .from(core_users)
          .leftJoin(
            chats_members,
            and(
              eq(chats_members.userId, core_users.id),
              eq(chats_members.conversationId, conversation.id),
              eq(chats_members.state, "active"),
            ),
          )
          .where(
            and(
              inArray(core_users.id, candidates),
              conversation.kind === "global"
                ? undefined
                : sql`${chats_members.id} is not null`,
            ),
          );
  const known = new Map(rows.map(row => [row.id, row]));
  const people = new Map(
    candidates
      .flatMap(id => known.get(id) ?? [])
      .slice(0, max)
      .map(row => [row.id, row]),
  );

  return resolveMentions(clean.body, { mentionAll, people });
};

/** Writes who a message mentions, replacing what was there. */
export const storeMentions = async (
  tx: Db,
  messageId: number,
  senderId: number,
  mentionIds: readonly number[],
): Promise<void> => {
  await tx
    .delete(chats_mentions)
    .where(eq(chats_mentions.messageId, messageId));
  const others = mentionIds.filter(id => id !== senderId);
  if (others.length === 0) return;
  await tx
    .insert(chats_mentions)
    .values(others.map(userId => ({ messageId, userId })));
};

/** The next place in a conversation; holds its row until the transaction ends. */
const takeSequence = async (
  tx: Db,
  conversationId: number,
  at: Date,
): Promise<{ mutation: number; sequence: number }> => {
  const [next] = await tx
    .update(chats_conversations)
    .set({
      lastMessageAt: at,
      lastSequence: sql`${chats_conversations.lastSequence} + 1`,
      mutation: sql`${chats_conversations.mutation} + 1`,
    })
    .where(eq(chats_conversations.id, conversationId))
    .returning({
      mutation: chats_conversations.mutation,
      sequence: chats_conversations.lastSequence,
    });

  return next ?? refuse("not_found");
};

/** The next change counter of a conversation; stamp it on every message the change touches. */
export const bumpMutation = async (
  tx: Db,
  conversationId: number,
): Promise<number> => {
  const [next] = await tx
    .update(chats_conversations)
    .set({ mutation: sql`${chats_conversations.mutation} + 1` })
    .where(eq(chats_conversations.id, conversationId))
    .returning({ mutation: chats_conversations.mutation });

  return next?.mutation ?? refuse("not_found");
};

/**
 * Stamps the messages that quote `ids`: an open window holds the quote as text,
 * so it has to read them again when what they quote changes or goes.
 */
export const stampReplies = async (
  tx: Db,
  {
    conversationId,
    ids,
    mutation,
  }: { conversationId: number; ids: readonly number[]; mutation: number },
): Promise<void> => {
  await tx
    .update(chats_messages)
    .set({ mutation })
    .where(
      and(
        inArray(chats_messages.replyToId, [...ids]),
        eq(chats_messages.conversationId, conversationId),
        isNull(chats_messages.deletedAt),
      ),
    );
};

const findReplyTarget = async (
  tx: Db,
  { conversation, viewer }: Access,
  id: number,
): Promise<null | number> => {
  const [row] = await tx
    .select({ id: chats_messages.id })
    .from(chats_messages)
    .where(
      and(
        eq(chats_messages.id, id),
        eq(chats_messages.conversationId, conversation.id),
        isNull(chats_messages.deletedAt),
        isNull(chats_messages.system),
        visibleMessages(tx, viewer.id),
      ),
    )
    .limit(1);

  return row?.id ?? null;
};

export interface WriteOptions {
  isForwarded?: boolean;
  isScheduled?: boolean;
}

/**
 * Checks a draft against the limits of its sender and the conversation, and
 * writes it. The transaction already holds the sender's standing and sends and
 * the conversation's row, and has decided that they may write here.
 */
export const writeMessage = async (
  scoped: Context,
  tx: Db,
  access: Access,
  draft: Draft,
  { isForwarded = false, isScheduled = false }: WriteOptions = {},
): Promise<MessageRow> => {
  const { conversation, viewer } = access;
  await assertRate(scoped, tx, viewer);
  await assertSlowMode(scoped, tx, access);
  if (draft.needsReview && conversation.kind === "global") {
    refuse("blocked_words");
  }
  if (draft.fileIds.length > 0) {
    if (conversation.status === "request") refuse("request_text_only");
    await assertCanAttach(scoped, access, draft.fileIds);
  }
  const replyToId =
    draft.replyToId === null
      ? null
      : await findReplyTarget(tx, access, draft.replyToId);
  // What a scheduled message answered may be gone by now; the message still goes.
  if (draft.replyToId !== null && replyToId === null && !isScheduled) {
    refuse("not_found");
  }
  const clean = await applyMentions(scoped, tx, access, draft.clean);

  const createdAt = new Date();
  const { mutation, sequence } = await takeSequence(
    tx,
    conversation.id,
    createdAt,
  );
  const [row] = await tx
    .insert(chats_messages)
    .values({
      body: clean.body,
      clientId: draft.clientId,
      context: draft.context,
      conversationId: conversation.id,
      createdAt,
      isForwarded,
      mentionsAll: clean.mentionsAll,
      mutation,
      replyToId,
      senderId: viewer.id,
      sequence,
      text: clean.text,
    })
    .returning(MESSAGE_COLUMNS);
  await storeMentions(tx, row.id, viewer.id, clean.mentionIds);
  if (draft.fileIds.length > 0) {
    await claimFiles(tx, {
      conversationId: conversation.id,
      fileIds: draft.fileIds,
      fromScheduled: isScheduled,
      messageId: row.id,
      uploaderId: viewer.id,
    });
  }
  if (conversation.kind !== "global") await unarchive(tx, conversation.id);

  return row;
};

/**
 * Records what happened in a group's timeline. Inside the transaction of the
 * change; it takes the conversation's row lock if that is not held yet.
 */
export const appendSystemMessage = async (
  tx: Db,
  conversationId: number,
  event: SystemEvent,
): Promise<MessageRow> => {
  const createdAt = new Date();
  const place = await takeSequence(tx, conversationId, createdAt);
  const [row] = await tx
    .insert(chats_messages)
    .values({ conversationId, createdAt, system: event, ...place })
    .returning(MESSAGE_COLUMNS);

  return row;
};
