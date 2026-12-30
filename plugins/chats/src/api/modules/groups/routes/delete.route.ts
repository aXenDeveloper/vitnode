import { buildRoute } from "@/api/builders";
import { cancelAiRuns } from "@/api/lib/ai/invalidate";
import { REFUSALS } from "@/api/lib/errors";
import { deleteGroup } from "@/api/lib/group-members";
import { zodIdParam } from "@/api/lib/params";
import { publishAccount, publishRevoked } from "@/api/lib/publish";
import { requireViewer } from "@/api/lib/viewer";

export const deleteGroupRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Delete a group for everyone, as its owner. Its messages and files are erased in the background",
    request: { params: zodIdParam },
    responses: { ...REFUSALS, 204: { description: "Deleted" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    const { inviteeIds, memberIds } = await deleteGroup(c, {
      conversationId,
      viewer,
    });
    cancelAiRuns(conversationId);
    publishRevoked(c, memberIds, conversationId);
    publishAccount(c, [...memberIds, ...inviteeIds]);

    return c.body(null, 204);
  },
});
