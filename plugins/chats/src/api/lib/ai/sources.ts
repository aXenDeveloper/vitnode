import type { Context } from "hono";

import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";

import { chats_conversations } from "@/database/conversations";
import { chats_messages } from "@/database/messages";

import type { Actor, Db } from "../viewer";
import type { AiGate } from "./gate";

import { visibleMessages } from "../access";
import { notBlockedPair } from "../relations";
import { loadAiGate, viewerScope } from "./gate";

/**
 * The messages AI may read for this viewer, for a `where`: visible to them,
 * from someone else who is covered by the consent and not ignored, and neither
 * deleted nor a system event.
 */
export const readableByAi = (db: Db, { access, consent }: AiGate): SQL => {
  const { conversation, relations, viewer } = access;

  return sql`${and(
    eq(chats_messages.conversationId, conversation.id),
    visibleMessages(db, viewer.id),
    // Also in a direct conversation, whose history stays readable.
    notBlockedPair(chats_messages.senderId, viewer.id),
    isNull(chats_messages.deletedAt),
    isNull(chats_messages.system),
    isNotNull(chats_messages.body),
    isNotNull(chats_messages.senderId),
    ne(chats_messages.senderId, viewer.id),
    relations.ignored.size > 0
      ? notInArray(chats_messages.senderId, [...relations.ignored])
      : undefined,
    consent.authorIds
      ? inArray(chats_messages.senderId, [...consent.authorIds])
      : undefined,
  )}`;
};

/** {@link readableByAi} within `(after, through]`, only messages with text of their own. */
export const unreadForSummary = (
  db: Db,
  gate: AiGate,
  { after, through }: { after: number; through: number },
): SQL =>
  sql`${and(
    readableByAi(db, gate),
    gt(chats_messages.sequence, after),
    lte(chats_messages.sequence, through),
    ne(chats_messages.text, ""),
  )}`;

/** Message id → the version that was read. */
export type Sources = ReadonlyMap<number, number>;

/** Which sources AI may still read, in the version it read them. `lock` keeps them so until the transaction ends. */
export const findValidSources = async (
  db: Db,
  gate: AiGate,
  sources: Sources,
  { lock = false }: { lock?: boolean } = {},
): Promise<Set<number>> => {
  if (sources.size === 0) return new Set();
  const query = db
    .select({ id: chats_messages.id, version: chats_messages.version })
    .from(chats_messages)
    .where(
      and(
        readableByAi(db, gate),
        inArray(chats_messages.id, [...sources.keys()]),
      ),
    )
    .orderBy(chats_messages.id);
  const rows = lock
    ? await query.for("share", { of: chats_messages })
    : await query;

  return new Set(
    rows.filter(row => sources.get(row.id) === row.version).map(row => row.id),
  );
};

export type ScopeKind = "consent" | "viewer";

export const scopeOf = async (
  db: Db,
  gate: AiGate,
  kind: ScopeKind,
): Promise<string> =>
  kind === "consent"
    ? gate.consent.scope
    : await viewerScope(db, gate.access, gate.consent);

/** What a run was started with, to compare with how things are now. */
export interface Snapshot {
  conversationId: number;
  kind: ScopeKind;
  scope: string;
  sources: Sources;
  viewer: Actor;
}

/**
 * Reads access, consent and the sources again. Refuses when access or consent
 * is gone; no source is valid when the scope changed meanwhile. In a
 * transaction pass `lock`: the conversation first, as every writer does, then
 * the messages, so an edit waits and then drops what is stored here.
 */
export const recheck = async (
  c: Context,
  db: Db,
  { conversationId, kind, scope, sources, viewer }: Snapshot,
  { lock = false }: { lock?: boolean } = {},
): Promise<{ gate: AiGate; valid: ReadonlySet<number> }> => {
  if (lock) {
    await db
      .select({ id: chats_conversations.id })
      .from(chats_conversations)
      .where(eq(chats_conversations.id, conversationId))
      .for("key share");
  }
  const gate = await loadAiGate(c, db, { conversationId, viewer });
  if ((await scopeOf(db, gate, kind)) !== scope) {
    return { gate, valid: new Set() };
  }

  return { gate, valid: await findValidSources(db, gate, sources, { lock }) };
};
