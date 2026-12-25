import { z } from "@hono/zod-openapi";
import { and, eq } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS, refuse } from "@/api/lib/errors";
import { clearInviteNotification } from "@/api/lib/group-announce";
import { acceptInvite } from "@/api/lib/group-invites";
import { announceGroup } from "@/api/lib/groups";
import { publishAccount } from "@/api/lib/publish";
import { readConversation } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";
import { chats_invites } from "@/database/conversations";

const params = z.object({ inviteId: z.coerce.number().int().positive() });

export const acceptInviteRoute = buildRoute({
  route: {
    method: "post",
    path: "/invites/{inviteId}/accept",
    description:
      "Join a group. `group_full` when the last seat went to someone else",
    request: { params },
    responses: { ...REFUSALS, 200: json(zodConversation, "The group") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { inviteId } = c.req.valid("param");
    const { conversationId, row } = await acceptInvite(c, viewer, inviteId);
    if (row) {
      publishAccount(c, [viewer.id]);
      await announceGroup(c, { conversationId, membersChanged: true, row });
      await clearInviteNotification(c, inviteId);
    }

    return c.json(
      await readConversation(c, viewer, conversationId),
      200,
      PRIVATE,
    );
  },
});

export const declineInviteRoute = buildRoute({
  route: {
    method: "post",
    path: "/invites/{inviteId}/decline",
    description: "Turn an invitation down. Nobody in the group is told",
    request: { params },
    responses: { ...REFUSALS, 204: { description: "Declined" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { inviteId } = c.req.valid("param");
    const [invite] = await c
      .get("db")
      .update(chats_invites)
      .set({ respondedAt: new Date(), status: "declined" })
      .where(
        and(
          eq(chats_invites.id, inviteId),
          eq(chats_invites.inviteeId, viewer.id),
          eq(chats_invites.status, "pending"),
        ),
      )
      .returning({ id: chats_invites.id });
    if (!invite) return refuse("not_found");
    publishAccount(c, [viewer.id]);
    await clearInviteNotification(c, inviteId);

    return c.body(null, 204);
  },
});
