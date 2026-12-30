import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { lockContentAuthorStanding } from "@vitnode/api/lib/moderation/sanctions/load";
import { and, count, eq, isNull } from "drizzle-orm";

import type { SystemEvent } from "@/contract/messages";
import type { MemberRole, MemberState } from "@/contract/values";

import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";
import { chats_files, chats_scheduled } from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { Access, ConversationRow, MemberRow } from "./access";
import type { MessageRow } from "./serialize";
import type { Actor, Db } from "./viewer";

import { loadAccess, loadMemberIds } from "./access";
import { cancelAiRuns } from "./ai/invalidate";
import { deliverChange } from "./deliver";
import { refuse } from "./errors";
import { queueFileDrop } from "./files-cleanup";
import { publishConversation } from "./publish";
import { contextOn } from "./request-context";
import { appendSystemMessage } from "./send";

/** An account that may still write; taken before any chats lock. */
export const assertMayAct = async (tx: Db, actor: Actor): Promise<void> => {
  if ((await lockContentAuthorStanding(tx, actor.id)) === "refused") {
    refuse("restricted");
  }
};

/** Loads a group for one of its members; 404 for any other conversation. `lock` holds its row. */
export const loadGroup = async (
  c: Context,
  db: Db,
  args: { conversationId: number; lock?: boolean; viewer: Actor },
): Promise<Access> => {
  const access = await loadAccess(contextOn(c, db), db, args);

  return access.conversation.kind === "group" ? access : refuse("not_found");
};

export const assertGroupRole = (
  access: Pick<Access, "member">,
  roles: readonly MemberRole[],
): void => {
  if (!roles.includes(access.member.role)) refuse("not_allowed");
};

/** A member as an actor, with the role they hold now; `null` once the account is gone. */
export const loadActor = async (
  db: Db,
  userId: null | number,
): Promise<Actor | null> => {
  if (userId === null) return null;
  const [row] = await db
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);

  return row ?? null;
};

export const countActiveMembers = async (
  db: Db,
  conversationId: number,
): Promise<number> => {
  const [row] = await db
    .select({ value: count() })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, conversationId),
        eq(chats_members.state, "active"),
      ),
    );

  return row?.value ?? 0;
};

/** The most members, the owner included, the owner's roles allow now. */
export const loadMaxMembers = async (
  c: Context,
  db: Db,
  ownerId: null | number,
): Promise<number> => {
  const owner = await loadActor(db, ownerId);
  if (!owner) return 0;

  return (
    (await getRoleSetting(
      contextOn(c, db),
      roleSettings.groups.max_members,
      owner,
    )) ?? 0
  );
};

/**
 * Refuses with `group_full` unless one more member fits. Only additions check
 * it: a group above a lowered limit keeps everyone it has. Hold the
 * conversation's row first.
 */
export const assertSeat = async (
  c: Context,
  tx: Db,
  conversation: Pick<ConversationRow, "id" | "ownerId">,
): Promise<void> => {
  const [max, members] = await Promise.all([
    loadMaxMembers(c, tx, conversation.ownerId),
    countActiveMembers(tx, conversation.id),
  ]);
  if (members >= max) refuse("group_full", { limit: max });
};

export const findActiveMember = async (
  db: Db,
  conversationId: number,
  userId: number,
): Promise<MemberRow | null> => {
  const [row] = await db
    .select()
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, conversationId),
        eq(chats_members.userId, userId),
        eq(chats_members.state, "active"),
      ),
    )
    .limit(1);

  return row ?? null;
};

/**
 * Ends a member's stay: what is written from now on stays hidden from them,
 * and what they had waiting here - invitations they sent, scheduled messages,
 * unsent files - goes. Hold the conversation's row first.
 */
export const closeStay = async (
  c: Context,
  tx: Db,
  {
    conversation,
    state,
    userId,
  }: {
    conversation: Pick<ConversationRow, "id" | "lastSequence">;
    state: Exclude<MemberState, "active">;
    userId: number;
  },
): Promise<void> => {
  const now = new Date();
  await tx
    .update(chats_members)
    .set({
      leftAt: now,
      role: "member",
      state,
      visibleUntil: conversation.lastSequence,
    })
    .where(
      and(
        eq(chats_members.conversationId, conversation.id),
        eq(chats_members.userId, userId),
        eq(chats_members.state, "active"),
      ),
    );
  await tx
    .update(chats_invites)
    .set({ respondedAt: now, status: "cancelled" })
    .where(
      and(
        eq(chats_invites.conversationId, conversation.id),
        eq(chats_invites.inviterId, userId),
        eq(chats_invites.status, "pending"),
      ),
    );
  const files = await tx
    .delete(chats_files)
    .where(
      and(
        eq(chats_files.conversationId, conversation.id),
        eq(chats_files.uploaderId, userId),
        isNull(chats_files.messageId),
      ),
    )
    .returning({ fileId: chats_files.fileId });
  await tx
    .delete(chats_scheduled)
    .where(
      and(
        eq(chats_scheduled.conversationId, conversation.id),
        eq(chats_scheduled.senderId, userId),
      ),
    );
  await queueFileDrop(
    c,
    tx,
    files.map(file => file.fileId),
  );
};

/** Raises the group's version and records what happened in its timeline. Hold its row first. */
export const touchGroup = async (
  tx: Db,
  conversationId: number,
  change: Partial<typeof chats_conversations.$inferInsert>,
  event: SystemEvent,
): Promise<MessageRow> => {
  const [row] = await tx
    .select({ version: chats_conversations.version })
    .from(chats_conversations)
    .where(eq(chats_conversations.id, conversationId));
  await tx
    .update(chats_conversations)
    .set({ ...change, version: (row?.version ?? 0) + 1 })
    .where(eq(chats_conversations.id, conversationId));

  return await appendSystemMessage(tx, conversationId, event);
};

/** After the commit: every member's browser reads the group again. `membersChanged` also stops AI runs. */
export const announceGroup = async (
  c: Context,
  {
    conversationId,
    membersChanged = false,
    row,
  }: { conversationId: number; membersChanged?: boolean; row?: MessageRow },
): Promise<void> => {
  if (membersChanged) cancelAiRuns(conversationId);
  publishConversation(
    c,
    await loadMemberIds(c.get("db"), conversationId),
    conversationId,
  );
  if (row) await deliverChange(c, { conversationId, isNew: true, row });
};
