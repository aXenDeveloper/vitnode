import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { REFUSALS } from "@/api/lib/errors";
import { changeRole } from "@/api/lib/group-members";
import { announceGroup } from "@/api/lib/groups";
import { zodIdUserParams } from "@/api/lib/params";
import { requireViewer } from "@/api/lib/viewer";

export const memberRoleRoute = buildRoute({
  route: {
    method: "patch",
    path: "/{id}/members/{userId}",
    description: "Make a member an admin or a plain member, as the owner",
    request: {
      params: zodIdUserParams,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ role: z.enum(["admin", "member"]) }),
          },
        },
      },
    },
    responses: { ...REFUSALS, 204: { description: "Changed" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id: conversationId, userId } = c.req.valid("param");
    const row = await changeRole(c, {
      conversationId,
      role: c.req.valid("json").role,
      userId,
      viewer,
    });
    if (row) await announceGroup(c, { conversationId, row });

    return c.body(null, 204);
  },
});
