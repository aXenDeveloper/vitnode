import { buildRoute } from "@/api/builders";
import { REFUSALS } from "@/api/lib/errors";
import { leaveGroup } from "@/api/lib/group-members";
import { announceGroup } from "@/api/lib/groups";
import { zodIdParam } from "@/api/lib/params";
import { publishAccount, publishRevoked } from "@/api/lib/publish";
import { requireViewer } from "@/api/lib/viewer";

export const leaveGroupRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/leave",
    description:
      "Leave a group. Its owner gets `owner_must_transfer` and hands it over or deletes it instead",
    request: { params: zodIdParam },
    responses: { ...REFUSALS, 204: { description: "Left" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    const row = await leaveGroup(c, { conversationId, viewer });
    publishRevoked(c, [viewer.id], conversationId);
    publishAccount(c, [viewer.id]);
    await announceGroup(c, { conversationId, membersChanged: true, row });

    return c.body(null, 204);
  },
});
