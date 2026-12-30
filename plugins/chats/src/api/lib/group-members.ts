import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { MemberRole } from "@/contract/values";

import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";
import { chats_files, chats_scheduled } from "@/database/messages";

import type { MessageRow } from "./serialize";
import type { Actor, Db } from "./viewer";

import { loadMemberIds, loadStandings } from "./access";
import { dropDerivedAi } from "./ai/invalidate";
import { refuse } from "./errors";
import { holdScheduledFiles } from "./files";
import {
  assertGroupRole,
  assertMayAct,
  closeStay,
  countActiveMembers,
  findActiveMember,
  loadActor,
  loadGroup,
  loadMaxMembers,
  touchGroup,
} from "./groups";
import { assertCanOwnGroup, holdQuota } from "./limits";
import { purgeConversationTask } from "./purge";
import { contextOn } from "./request-context";

interface GroupTarget {
  conversationId: number;
  userId: number;
  viewer: Actor;
}

const setRole = async (
  tx: Db,
  conversationId: number,
  userId: number,
  role: MemberRole,
): Promise<void> => {
  await tx
    .update(chats_members)
    .set({ role })
    .where(
      and(
        eq(chats_members.conversationId, conversationId),
        eq(chats_members.userId, userId),
        eq(chats_members.state, "active"),
      ),
    );
};

/** Makes a member an admin, or an admin a member again. Only the owner can. */
export const changeRole = async (
  c: Context,
  {
    conversationId,
    role,
    userId,
    viewer,
  }: { role: "admin" | "member" } & GroupTarget,
): Promise<MessageRow | null> =>
  await c.get("db").transaction(async tx => {
    await assertMayAct(tx, viewer);
    const access = await loadGroup(c, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    assertGroupRole(access, ["owner"]);
    const target = await findActiveMember(tx, conversationId, userId);
    if (!target) return refuse("not_found");
    if (target.role === "owner") return refuse("not_allowed");
    if (target.role === role) return null;
    await setRole(tx, conversationId, userId, role);

    return await touchGroup(
      tx,
      conversationId,
      {},
      {
        actorId: viewer.id,
        targetId: userId,
        type: "role_changed",
        value: role,
      },
    );
  });

/** Removes a member: the owner anyone else, an admin only plain members. */
export const removeMember = async (
  c: Context,
  { conversationId, userId, viewer }: GroupTarget,
): Promise<MessageRow> =>
  await c.get("db").transaction(async tx => {
    await assertMayAct(tx, viewer);
    const access = await loadGroup(c, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    assertGroupRole(access, ["owner", "admin"]);
    const target = await findActiveMember(tx, conversationId, userId);
    if (!target) return refuse("not_found");
    if (
      userId === viewer.id ||
      target.role === "owner" ||
      (access.member.role === "admin" && target.role !== "member")
    ) {
      return refuse("not_allowed");
    }
    await closeStay(c, tx, {
      conversation: access.conversation,
      state: "removed",
      userId,
    });
    await dropDerivedAi(tx, { conversationId });

    return await touchGroup(
      tx,
      conversationId,
      {},
      {
        actorId: viewer.id,
        targetId: userId,
        type: "member_removed",
        value: null,
      },
    );
  });

/** Leaves a group. The owner has to hand it over or delete it instead. */
export const leaveGroup = async (
  c: Context,
  { conversationId, viewer }: Omit<GroupTarget, "userId">,
): Promise<MessageRow> =>
  await c.get("db").transaction(async tx => {
    const access = await loadGroup(c, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    if (access.member.role === "owner") return refuse("owner_must_transfer");
    await closeStay(c, tx, {
      conversation: access.conversation,
      state: "left",
      userId: viewer.id,
    });
    await dropDerivedAi(tx, { conversationId });

    return await touchGroup(
      tx,
      conversationId,
      {},
      {
        actorId: viewer.id,
        targetId: null,
        type: "member_left",
        value: null,
      },
    );
  });

/**
 * Hands a group to another member, who must have room for it under their own
 * role: one more owned group, one more active conversation and enough seats for
 * everyone in it. What they lack is not told; the owner only learns that it is
 * not possible.
 */
export const transferGroup = async (
  c: Context,
  { conversationId, userId, viewer }: GroupTarget,
): Promise<MessageRow> =>
  await c.get("db").transaction(async tx => {
    if (userId === viewer.id) return refuse("not_allowed");
    await assertMayAct(tx, viewer);
    await holdQuota(tx, viewer.id, userId);
    const access = await loadGroup(c, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    assertGroupRole(access, ["owner"]);
    const [target, next] = await Promise.all([
      findActiveMember(tx, conversationId, userId),
      loadActor(tx, userId),
    ]);
    if (!target || !next) return refuse("not_found");

    const standings = await loadStandings(contextOn(c, tx), tx, [userId]);
    const standing = standings.get(userId);
    if (
      standing === "gone" ||
      standing === "refused" ||
      standing === "suspended" ||
      access.relations.blocked.has(userId)
    ) {
      return refuse("unavailable");
    }
    try {
      await assertCanOwnGroup(c, tx, next);
    } catch (error) {
      // Their limits are theirs to know.
      if (error instanceof HTTPException && error.status < 500) {
        return refuse("unavailable");
      }
      throw error;
    }
    const [max, members] = await Promise.all([
      loadMaxMembers(c, tx, userId),
      countActiveMembers(tx, conversationId),
    ]);
    if (members > max) return refuse("unavailable");

    await setRole(tx, conversationId, viewer.id, "admin");
    await setRole(tx, conversationId, userId, "owner");

    return await touchGroup(
      tx,
      conversationId,
      { ownerId: userId },
      {
        actorId: viewer.id,
        targetId: userId,
        type: "ownership_transferred",
        value: null,
      },
    );
  });

/**
 * Closes a group for everyone at once and leaves emptying it to a job.
 * Whoever was in it is returned, to be told after the commit.
 */
export const closeGroup = async (
  c: Context,
  tx: Db,
  conversationId: number,
): Promise<number[]> => {
  const now = new Date();
  const memberIds = await loadMemberIds(tx, conversationId);
  await tx
    .update(chats_conversations)
    .set({ deletedAt: now })
    .where(eq(chats_conversations.id, conversationId));
  await tx
    .update(chats_invites)
    .set({ respondedAt: now, status: "cancelled" })
    .where(
      and(
        eq(chats_invites.conversationId, conversationId),
        eq(chats_invites.status, "pending"),
      ),
    );
  await holdScheduledFiles(tx, eq(chats_files.conversationId, conversationId));
  await tx
    .delete(chats_scheduled)
    .where(eq(chats_scheduled.conversationId, conversationId));
  await dropDerivedAi(tx, { conversationId });
  await c
    .get("queue")
    .dispatch(
      purgeConversationTask,
      { conversationId },
      { dedupeKey: `purge:${conversationId}`, tx },
    );

  return memberIds;
};

export const deleteGroup = async (
  c: Context,
  { conversationId, viewer }: Omit<GroupTarget, "userId">,
): Promise<{ inviteeIds: number[]; memberIds: number[] }> =>
  await c.get("db").transaction(async tx => {
    const access = await loadGroup(c, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    assertGroupRole(access, ["owner"]);
    const invitees = await tx
      .select({ userId: chats_invites.inviteeId })
      .from(chats_invites)
      .where(
        and(
          eq(chats_invites.conversationId, conversationId),
          eq(chats_invites.status, "pending"),
        ),
      );

    return {
      inviteeIds: invitees.map(row => row.userId),
      memberIds: await closeGroup(c, tx, conversationId),
    };
  });
