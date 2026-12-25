import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { findHeldUserIds } from "@vitnode/api/lib/account-holds/holds";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { loadActiveSanctions } from "@vitnode/api/lib/moderation/sanctions/load";
import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import type { WriteBlock } from "@/contract/conversations";
import type { ChatsSettings } from "@/contract/settings";

import {
  chats_conversations,
  chats_members,
  chats_restrictions,
} from "@/database/conversations";
import { chats_hidden, chats_messages } from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { PairFacts } from "./policy";
import type { Relations } from "./relations";
import type { LoadedPreferences } from "./settings";
import type { Actor, Db } from "./viewer";

import { refuse } from "./errors";
import { statusFor, writeBlock } from "./policy";
import { loadRelations, notBlockedPair } from "./relations";
import { loadRoleValues } from "./role-values";
import { loadChatsSettings, loadPreferences } from "./settings";
import { allOf } from "./where";

export type ConversationRow = typeof chats_conversations.$inferSelect;
export type MemberRow = typeof chats_members.$inferSelect;

/** How far an account's restrictions reach; `gone` for one that is deleted or on hold. */
export type Standing =
  | "allowed"
  | "approval"
  | "gone"
  | "refused"
  | "suspended";

/**
 * Whether each account may act now: `refused` for a posting restriction,
 * `suspended` for one that is a guest everywhere, `gone` for a held or unknown
 * account; `approval` when their posts wait for a person, which chats have no
 * queue for. Read live, for the request's member,
 * a socket's or a job's alike.
 */
export const loadStandings = async (
  c: Context,
  db: Db,
  userIds: readonly number[],
): Promise<Map<number, Standing>> => {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const [rows, sanctions, held] = await Promise.all([
    db
      .select({ id: core_users.id })
      .from(core_users)
      .where(inArray(core_users.id, ids)),
    loadActiveSanctions(db, ids),
    findHeldUserIds(c, ids),
  ]);
  const known = new Set(rows.map(row => row.id));
  const heldIds = new Set(held);

  return new Map(
    ids.map(id => {
      const types = new Set((sanctions.get(id) ?? []).map(item => item.type));
      if (!known.has(id) || heldIds.has(id)) return [id, "gone"];
      if (types.has("suspension")) return [id, "suspended"];
      if (types.has("posting_restriction")) return [id, "refused"];

      return [id, types.has("content_approval") ? "approval" : "allowed"];
    }),
  );
};

/** A conversation the viewer is in, with everything the rules need about them. */
export interface Access {
  conversation: ConversationRow;
  /** The other member of a direct conversation; `null` once their account is gone. */
  peerId: null | number;
  relations: Relations;
  settings: ChatsSettings & { revision: number };
  viewer: Actor;
  member: MemberRow;
  preferences: LoadedPreferences;
}

export const directPeerId = (
  row: Pick<ConversationRow, "directHighId" | "directLowId">,
  viewerId: number,
): null | number =>
  row.directLowId === viewerId ? row.directHighId : row.directLowId;

/** The site's global chat, created the first time it is needed. */
export const ensureGlobalConversation = async (
  db: Db,
): Promise<ConversationRow> => {
  const read = async () =>
    await db
      .select()
      .from(chats_conversations)
      .where(eq(chats_conversations.kind, "global"))
      .limit(1);
  const [existing] = await read();
  if (existing) return existing;
  await db
    .insert(chats_conversations)
    .values({ kind: "global" })
    .onConflictDoNothing();
  const [created] = await read();
  if (!created) throw new Error("The global chat was not created.");

  return created;
};

/**
 * The viewer's private place in the global chat, added when they first open
 * it. Reading starts at the newest message then, so a new member does not find
 * thousands unread.
 */
export const ensureGlobalMember = async (
  db: Db,
  conversation: Pick<ConversationRow, "id" | "lastSequence">,
  userId: number,
): Promise<void> => {
  await db
    .insert(chats_members)
    .values({
      conversationId: conversation.id,
      lastReadSequence: conversation.lastSequence,
      userId,
    })
    .onConflictDoNothing();
};

/**
 * Loads a conversation for someone in it, or answers 404 - the same for one
 * that does not exist, was deleted, or that they left. The global chat needs
 * the site switch and the role's grant instead of an invitation. `lock` holds
 * the conversation's row for a write that numbers messages or counts members;
 * take account and block locks first.
 */
export const loadAccess = async (
  c: Context,
  db: Db,
  {
    conversationId,
    lock = false,
    viewer,
  }: { conversationId: number; lock?: boolean; viewer: Actor },
): Promise<Access> => {
  const query = db
    .select()
    .from(chats_conversations)
    .where(
      and(
        eq(chats_conversations.id, conversationId),
        isNull(chats_conversations.deletedAt),
      ),
    )
    .limit(1);
  const [conversation] = lock ? await query.for("update") : await query;
  if (!conversation) return refuse("not_found");
  const settings = await loadChatsSettings(db);

  if (conversation.kind === "global") {
    if (
      !settings.globalEnabled ||
      !(await getRoleSetting(c, roleSettings.global.read, viewer))
    ) {
      return refuse("not_found");
    }
    await ensureGlobalMember(db, conversation, viewer.id);
  }

  const [[member], relations, preferences] = await Promise.all([
    db
      .select()
      .from(chats_members)
      .where(
        and(
          eq(chats_members.conversationId, conversationId),
          eq(chats_members.userId, viewer.id),
          eq(chats_members.state, "active"),
        ),
      )
      .limit(1),
    loadRelations(db, viewer.id),
    loadPreferences(db, settings, [viewer.id]),
  ]);
  const own = preferences.get(viewer.id);
  if (!member || !own) return refuse("not_found");

  return {
    conversation,
    member,
    peerId:
      conversation.kind === "direct"
        ? directPeerId(conversation, viewer.id)
        : null,
    preferences: own,
    relations,
    settings,
    viewer,
  };
};

/** The facts about the other side of a direct conversation, read live. */
export const loadPairFacts = async (
  c: Context,
  db: Db,
  {
    peerId,
    preferences,
    relations,
    settings,
  }: Pick<Access, "peerId" | "preferences" | "relations" | "settings">,
): Promise<PairFacts> => {
  if (peerId === null) {
    return {
      isBlocked: false,
      isPeerReachable: false,
      peerAllowsDirect: false,
      viewerAllowsDirect: preferences.allowDirect,
    };
  }
  const [standings, peers, canUse] = await Promise.all([
    loadStandings(c, db, [peerId]),
    loadPreferences(db, settings, [peerId]),
    loadRoleValues(c, db, roleSettings.access.use, [peerId]),
  ]);

  return {
    isBlocked: relations.blocked.has(peerId),
    // Someone who may not post can still be written to; someone gone, or whose
    // roles do not open chats, cannot.
    isPeerReachable:
      standings.get(peerId) !== "gone" && canUse.get(peerId) === true,
    peerAllowsDirect: peers.get(peerId)?.allowDirect ?? false,
    viewerAllowsDirect: preferences.allowDirect,
  };
};

/** The end of the viewer's silence in the global chat, or `null`. */
export const findSilence = async (
  db: Db,
  userId: number,
): Promise<Date | null> => {
  const [row] = await db
    .select({ expiresAt: chats_restrictions.expiresAt })
    .from(chats_restrictions)
    .where(
      and(
        eq(chats_restrictions.userId, userId),
        isNull(chats_restrictions.revokedAt),
        gt(chats_restrictions.expiresAt, new Date()),
      ),
    )
    .orderBy(sql`${chats_restrictions.expiresAt} desc`)
    .limit(1);

  return row?.expiresAt ?? null;
};

/** Why the viewer cannot write in this conversation right now, or `null`. */
export const findWriteBlock = async (
  c: Context,
  db: Db,
  access: Access,
): Promise<null | WriteBlock> => {
  const { conversation, settings, viewer } = access;
  const isGlobal = conversation.kind === "global";
  const [standings, canUse, canPost, silence, pair] = await Promise.all([
    loadStandings(c, db, [viewer.id]),
    getRoleSetting(c, roleSettings.access.use, viewer),
    isGlobal ? getRoleSetting(c, roleSettings.global.post, viewer) : true,
    isGlobal ? findSilence(db, viewer.id) : null,
    conversation.kind === "direct" ? loadPairFacts(c, db, access) : null,
  ]);
  const standing = standings.get(viewer.id) ?? "gone";
  const isFeatureOff =
    (conversation.kind === "direct" && !settings.directEnabled) ||
    (conversation.kind === "group" && !settings.groupsEnabled);

  return writeBlock({
    hasGrant: canUse && canPost && !isFeatureOff,
    isReadOnly: settings.globalReadOnly,
    isRestricted:
      standing === "gone" ||
      standing === "refused" ||
      standing === "suspended" ||
      (isGlobal && standing === "approval"),
    isSilenced: silence !== null,
    kind: conversation.kind,
    pair,
    status: statusFor(conversation, viewer.id),
    viewerStarted: conversation.initiatorId === viewer.id,
  });
};

/** {@link findWriteBlock} for a write: throws the refusal instead of naming it. */
export const assertCanWrite = async (
  c: Context,
  db: Db,
  access: Access,
): Promise<void> => {
  const block = await findWriteBlock(c, db, access);
  if (!block) return;
  if (block === "silenced") {
    const until = await findSilence(db, access.viewer.id);
    refuse("silenced", until ? { retryAt: until } : {});
  }
  if (
    block === "request_received" ||
    block === "declined" ||
    block === "closed"
  ) {
    refuse("read_only");
  }
  refuse(
    block as Exclude<typeof block, "closed" | "declined" | "request_received">,
  );
};

const NOBODY: ReadonlySet<number> = new Set();

/** Whose content a block hides from the reader here; see {@link visibleMessages}. */
export const hiddenAuthors = ({
  conversation,
  relations,
}: Pick<Access, "conversation" | "relations">): ReadonlySet<number> =>
  conversation.kind === "direct" ? NOBODY : relations.blocked;

/**
 * Which messages of `chats_messages` a member can see, for any `where`: written
 * during one of their stays, not hidden by them, and, outside direct
 * conversations, not by someone with a block between them. Two members keep
 * the history they share when one blocks the other; it only turns read-only.
 * Put it in every read - history, search, quotes, pins,
 * files, counters and AI - before paging. Deleted ones still pass: they show as
 * tombstones. It does not check that the member is still in the conversation;
 * {@link loadAccess} does.
 */
export const visibleMessages = (db: Db, viewerId: number): SQL => {
  const stay = db
    .select({ id: chats_members.id })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, chats_messages.conversationId),
        eq(chats_members.userId, viewerId),
        gt(chats_messages.sequence, chats_members.visibleAfter),
        or(
          isNull(chats_members.visibleUntil),
          lte(chats_messages.sequence, chats_members.visibleUntil),
        ),
      ),
    );

  const isDirect = exists(
    db
      .select({ id: chats_conversations.id })
      .from(chats_conversations)
      .where(
        and(
          eq(chats_conversations.id, chats_messages.conversationId),
          eq(chats_conversations.kind, "direct"),
        ),
      ),
  );

  return allOf(
    exists(stay),
    sql`not exists (select 1 from ${chats_hidden} where ${chats_hidden.messageId} = ${chats_messages.id} and ${chats_hidden.userId} = ${viewerId})`,
    sql`(${isDirect} or ${notBlockedPair(chats_messages.senderId, viewerId)})`,
  );
};

/** The active members of a conversation, for deliveries. Never call it for the global chat. */
export const loadMemberIds = async (
  db: Db,
  conversationId: number,
): Promise<number[]> => {
  const rows = await db
    .select({ userId: chats_members.userId })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, conversationId),
        eq(chats_members.state, "active"),
      ),
    );

  return rows.map(row => row.userId);
};
