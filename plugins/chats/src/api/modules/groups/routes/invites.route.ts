import { z } from "@hono/zod-openapi";
import { loadPublicPeople } from "@vitnode/api/lib/public-people";
import { and, desc, eq, gt } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS, refuse } from "@/api/lib/errors";
import {
  announceInvites,
  clearInviteNotification,
} from "@/api/lib/group-announce";
import { inviteMembers, MAX_INVITES_AT_ONCE } from "@/api/lib/group-invites";
import {
  assertGroupRole,
  assertMayAct,
  assertSeat,
  loadGroup,
} from "@/api/lib/groups";
import { holdQuota } from "@/api/lib/limits";
import { zodIdParam } from "@/api/lib/params";
import { publishAccount } from "@/api/lib/publish";
import { requireViewer } from "@/api/lib/viewer";
import { zodGroupInvite } from "@/contract/conversations";
import { zodPeople } from "@/contract/messages";
import { chats_invites } from "@/database/conversations";

export const listInvitesRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}/invites",
    description: "A group's open invitations, for its owner and admins",
    request: { params: zodIdParam },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ invites: z.array(zodGroupInvite), people: zodPeople }),
        "Newest first",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadGroup(c, db, {
      conversationId: c.req.valid("param").id,
      viewer,
    });
    assertGroupRole(access, ["owner", "admin"]);
    const rows = await db
      .select()
      .from(chats_invites)
      .where(
        and(
          eq(chats_invites.conversationId, access.conversation.id),
          eq(chats_invites.status, "pending"),
          gt(chats_invites.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(chats_invites.id))
      .limit(250);
    const people = await loadPublicPeople(
      c,
      rows.flatMap(row => [row.inviteeId, row.inviterId]),
    );

    return c.json(
      {
        invites: rows.map(row => ({
          createdAt: row.createdAt.toISOString(),
          expiresAt: row.expiresAt.toISOString(),
          id: row.id,
          inviteeId: row.inviteeId,
          inviterId: row.inviterId,
        })),
        people: Object.fromEntries(people),
      },
      200,
      PRIVATE,
    );
  },
});

const zodUserIds = z.array(z.number().int().positive());

export const createInvitesRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/invites",
    description:
      "Invite members, as the owner or an admin. `refused` lists who could not be invited, never why",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              userIds: zodUserIds.min(1).max(MAX_INVITES_AT_ONCE),
            }),
          },
        },
      },
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ invited: zodUserIds, refused: zodUserIds }),
        "What came of each invitation",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    const outcome = await c.get("db").transaction(async tx => {
      await assertMayAct(tx, viewer);
      // The daily number counts all of their groups, so no other invitation of theirs may run meanwhile.
      await holdQuota(tx, viewer.id);
      const access = await loadGroup(c, tx, {
        conversationId,
        lock: true,
        viewer,
      });
      assertGroupRole(access, ["owner", "admin"]);
      if (!access.settings.groupsEnabled) refuse("feature_off");
      await assertSeat(c, tx, access.conversation);

      return await inviteMembers(c, tx, {
        conversation: access.conversation,
        inviter: viewer,
        settings: access.settings,
        userIds: c.req.valid("json").userIds,
      });
    });
    await announceInvites(c, viewer.id, outcome);

    return c.json(
      { invited: outcome.invited, refused: outcome.refused },
      200,
      PRIVATE,
    );
  },
});

export const cancelInviteRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{id}/invites/{inviteId}",
    description: "Withdraw an open invitation, as the owner or an admin",
    request: {
      params: zodIdParam.extend({
        inviteId: z.coerce.number().int().positive(),
      }),
    },
    responses: { ...REFUSALS, 204: { description: "Withdrawn" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id: conversationId, inviteId } = c.req.valid("param");
    const access = await loadGroup(c, c.get("db"), { conversationId, viewer });
    assertGroupRole(access, ["owner", "admin"]);
    const [invite] = await c
      .get("db")
      .update(chats_invites)
      .set({ respondedAt: new Date(), status: "cancelled" })
      .where(
        and(
          eq(chats_invites.id, inviteId),
          eq(chats_invites.conversationId, conversationId),
          eq(chats_invites.status, "pending"),
        ),
      )
      .returning({ inviteeId: chats_invites.inviteeId });
    if (!invite) return refuse("not_found");
    publishAccount(c, [invite.inviteeId]);
    await clearInviteNotification(c, inviteId);

    return c.body(null, 204);
  },
});
