import { buildRoute } from "@/api/builders";
import { REFUSALS } from "@/api/lib/errors";
import { removeMember } from "@/api/lib/group-members";
import { announceGroup } from "@/api/lib/groups";
import { zodIdUserParams } from "@/api/lib/params";
import { publishAccount, publishRevoked } from "@/api/lib/publish";
import { requireViewer } from "@/api/lib/viewer";

export const removeMemberRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{id}/members/{userId}",
    description:
      "Remove a member: the owner anyone else, an admin only plain members",
    request: { params: zodIdUserParams },
    responses: { ...REFUSALS, 204: { description: "Removed" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id: conversationId, userId } = c.req.valid("param");
    const row = await removeMember(c, { conversationId, userId, viewer });
    publishRevoked(c, [userId], conversationId);
    publishAccount(c, [userId]);
    await announceGroup(c, { conversationId, membersChanged: true, row });

    return c.body(null, 204);
  },
});
