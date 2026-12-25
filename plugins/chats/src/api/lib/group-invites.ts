import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, count, eq, gt, inArray, or } from "drizzle-orm";

import type { SystemEvent } from "@/contract/messages";

import { REQUEST_TTL_DAYS } from "@/contract/values";
import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";
import { roleSettings } from "@/role-settings";

import type { Access, ConversationRow } from "./access";
import type { MessageRow } from "./serialize";
import type { Actor, Db } from "./viewer";

import { loadStandings } from "./access";
import { dropDerivedAi } from "./ai/invalidate";
import { refuse } from "./errors";
import {
  assertMayAct,
  assertSeat,
  findActiveMember,
  touchGroup,
} from "./groups";
import { holdBlocksBetween, loadRelations } from "./relations";
import { contextOn } from "./request-context";
import { loadChatsSettings, loadPreferences } from "./settings";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Members one request can invite, and invitations a group can have open. */
export const MAX_INVITES_AT_ONCE = 50;
const MAX_PENDING_INVITES = 250;

/** Members one member can invite in 24 hours, over all of their groups. */
const MAX_INVITES_PER_DAY = 100;

/** After a "no" or a withdrawal, the same group cannot ask the same member again for this long. */
const ASK_AGAIN_MS = DAY_MS;

export interface InviteOutcome {
  /** Members with an open invitation now, including ones who already had it. */
  invited: number[];
  inviteIds: { inviteeId: number; inviteId: number }[];
  /** Everyone else, for whatever reason: the answer never says which one. */
  refused: number[];
}

/**
 * Invites members to a group whose row the transaction holds. Their "Allow
 * group invitations" switch, blocks in either direction and their account
 * decide; whoever does not pass is only listed as refused. Seats are not
 * reserved: accepting checks for one.
 */
export const inviteMembers = async (
  c: Context,
  tx: Db,
  {
    conversation,
    inviter,
    settings,
    userIds,
  }: {
    conversation: Pick<ConversationRow, "id">;
    inviter: Actor;
    settings: Access["settings"];
    userIds: readonly number[];
  },
): Promise<InviteOutcome> => {
  const asked = [...new Set(userIds)].filter(id => id !== inviter.id);
  if (asked.length === 0) return { inviteIds: [], invited: [], refused: [] };

  const now = new Date();
  const scoped = contextOn(c, tx);
  const [accounts, standings, preferences, relations, members, invites, today] =
    await Promise.all([
      tx
        .select({ id: core_users.id, roleId: core_users.roleId })
        .from(core_users)
        .where(inArray(core_users.id, asked)),
      loadStandings(scoped, tx, asked),
      loadPreferences(tx, settings, asked),
      loadRelations(tx, inviter.id),
      tx
        .select({ userId: chats_members.userId })
        .from(chats_members)
        .where(
          and(
            eq(chats_members.conversationId, conversation.id),
            inArray(chats_members.userId, asked),
            eq(chats_members.state, "active"),
          ),
        ),
      tx
        .select({
          expiresAt: chats_invites.expiresAt,
          id: chats_invites.id,
          inviteeId: chats_invites.inviteeId,
          status: chats_invites.status,
        })
        .from(chats_invites)
        .where(
          and(
            eq(chats_invites.conversationId, conversation.id),
            or(
              eq(chats_invites.status, "pending"),
              and(
                inArray(chats_invites.status, ["cancelled", "declined"]),
                gt(
                  chats_invites.respondedAt,
                  new Date(now.getTime() - ASK_AGAIN_MS),
                ),
              ),
            ),
          ),
        ),
      tx
        .select({ value: count() })
        .from(chats_invites)
        .where(
          and(
            eq(chats_invites.inviterId, inviter.id),
            gt(chats_invites.createdAt, new Date(now.getTime() - DAY_MS)),
          ),
        ),
    ]);
  const inGroup = new Set(members.map(row => row.userId));
  const askedLately = new Set(
    invites.filter(row => row.status !== "pending").map(row => row.inviteeId),
  );
  const open = invites.filter(
    row => row.status === "pending" && row.expiresAt > now,
  );
  const openInvitees = new Set(open.map(row => row.inviteeId));

  const allowed: number[] = [];
  for (const account of accounts) {
    const { id } = account;
    if (
      openInvitees.has(id) ||
      inGroup.has(id) ||
      askedLately.has(id) ||
      relations.blocked.has(id) ||
      standings.get(id) === "gone" ||
      preferences.get(id)?.allowInvites !== true ||
      !(await getRoleSetting(scoped, roleSettings.access.use, account))
    ) {
      continue;
    }
    allowed.push(id);
  }
  const fresh = allowed.slice(
    0,
    Math.max(
      0,
      Math.min(
        MAX_PENDING_INVITES - open.length,
        MAX_INVITES_PER_DAY - (today[0]?.value ?? 0),
      ),
    ),
  );

  const lapsed = invites
    .filter(row => row.status === "pending" && row.expiresAt <= now)
    .map(row => row.id);
  if (lapsed.length > 0) {
    await tx
      .update(chats_invites)
      .set({ respondedAt: now, status: "expired" })
      .where(inArray(chats_invites.id, lapsed));
  }
  const created =
    fresh.length === 0
      ? []
      : await tx
          .insert(chats_invites)
          .values(
            fresh.map(inviteeId => ({
              conversationId: conversation.id,
              expiresAt: new Date(now.getTime() + REQUEST_TTL_DAYS * DAY_MS),
              inviteeId,
              inviterId: inviter.id,
            })),
          )
          .onConflictDoNothing()
          .returning({
            id: chats_invites.id,
            inviteeId: chats_invites.inviteeId,
          });
  const invited = asked.filter(
    id => openInvitees.has(id) || created.some(row => row.inviteeId === id),
  );

  return {
    inviteIds: created.map(row => ({
      inviteId: row.id,
      inviteeId: row.inviteeId,
    })),
    invited,
    refused: asked.filter(id => !invited.includes(id)),
  };
};

/**
 * Accepts an invitation and takes a seat. The group's row is held while seats
 * are counted, so two members accepting the last one get one success and one
 * `group_full`. Everything is checked again as it is now: the invitee's switch
 * and account, blocks with the inviter, and the limit of the owner's current
 * role. Accepting twice answers the same.
 */
export const acceptInvite = async (
  c: Context,
  viewer: Actor,
  inviteId: number,
): Promise<{ conversationId: number; row: MessageRow | null }> => {
  const [known] = await c
    .get("db")
    .select({
      conversationId: chats_invites.conversationId,
      inviterId: chats_invites.inviterId,
    })
    .from(chats_invites)
    .where(
      and(
        eq(chats_invites.id, inviteId),
        eq(chats_invites.inviteeId, viewer.id),
      ),
    )
    .limit(1);
  if (!known) return refuse("not_found");

  return await c.get("db").transaction(async tx => {
    await assertMayAct(tx, viewer);
    await holdBlocksBetween(tx, viewer.id, known.inviterId);
    const [conversation] = await tx
      .select()
      .from(chats_conversations)
      .where(eq(chats_conversations.id, known.conversationId))
      .for("update");
    if (!conversation || conversation.deletedAt) return refuse("not_found");
    const [invite] = await tx
      .select()
      .from(chats_invites)
      .where(eq(chats_invites.id, inviteId))
      .for("update");
    if (!invite) return refuse("not_found");
    if (await findActiveMember(tx, conversation.id, viewer.id)) {
      return { conversationId: conversation.id, row: null };
    }
    if (invite.status === "expired") return refuse("request_expired");
    if (invite.status !== "pending") return refuse("not_found");
    if (invite.expiresAt <= new Date()) return refuse("request_expired");

    const settings = await loadChatsSettings(tx);
    if (!settings.groupsEnabled) refuse("feature_off");
    const [preferences, relations] = await Promise.all([
      loadPreferences(tx, settings, [viewer.id]),
      loadRelations(tx, viewer.id),
    ]);
    if (preferences.get(viewer.id)?.allowInvites !== true) {
      refuse("invites_off");
    }
    if (relations.blocked.has(invite.inviterId)) refuse("unavailable");
    await assertSeat(c, tx, conversation);

    const [member] = await tx
      .insert(chats_members)
      .values({
        conversationId: conversation.id,
        lastDeliveredSequence: conversation.lastSequence,
        lastReadSequence: conversation.lastSequence,
        userId: viewer.id,
        visibleAfter: conversation.shareHistory ? 0 : conversation.lastSequence,
      })
      .returning({ id: chats_members.id });
    await tx
      .update(chats_invites)
      .set({ respondedAt: new Date(), status: "accepted" })
      .where(eq(chats_invites.id, invite.id));
    await dropDerivedAi(tx, { conversationId: conversation.id });
    const event: SystemEvent = {
      actorId: viewer.id,
      targetId: null,
      type: "member_joined",
      value: null,
    };
    const row = await touchGroup(tx, conversation.id, {}, event);
    // Their own "joined" line is not news to them.
    await tx
      .update(chats_members)
      .set({
        lastDeliveredSequence: row.sequence,
        lastReadSequence: row.sequence,
      })
      .where(eq(chats_members.id, member.id));

    return { conversationId: conversation.id, row };
  });
};

/** Withdraws open invitations between two members, for a new block. Returns whose badge changed. */
export const cancelInvitesBetween = async (
  db: Db,
  first: number,
  second: number,
): Promise<number[]> => {
  const rows = await db
    .update(chats_invites)
    .set({ respondedAt: new Date(), status: "cancelled" })
    .where(
      and(
        eq(chats_invites.status, "pending"),
        or(
          and(
            eq(chats_invites.inviterId, first),
            eq(chats_invites.inviteeId, second),
          ),
          and(
            eq(chats_invites.inviterId, second),
            eq(chats_invites.inviteeId, first),
          ),
        ),
      ),
    )
    .returning({ inviteeId: chats_invites.inviteeId });

  return [...new Set(rows.map(row => row.inviteeId))];
};

/** Withdraws every open invitation to a member who turned invitations off. */
export const cancelInvitesTo = async (
  db: Db,
  userId: number,
): Promise<void> => {
  await db
    .update(chats_invites)
    .set({ respondedAt: new Date(), status: "cancelled" })
    .where(
      and(
        eq(chats_invites.inviteeId, userId),
        eq(chats_invites.status, "pending"),
      ),
    );
};
