import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { transferGroup } from "@/api/lib/group-members";
import { announceGroup } from "@/api/lib/groups";
import { zodIdParam } from "@/api/lib/params";
import { publishAccount } from "@/api/lib/publish";
import { readConversation } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";

export const transferGroupRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/transfer",
    description:
      "Make another member the owner, when their role has room for this group",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ userId: z.number().int().positive() }),
          },
        },
      },
    },
    responses: {
      ...REFUSALS,
      200: json(zodConversation, "The group; the caller is an admin now"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    const { userId } = c.req.valid("json");
    const row = await transferGroup(c, { conversationId, userId, viewer });
    publishAccount(c, [viewer.id, userId]);
    await announceGroup(c, { conversationId, row });

    return c.json(
      await readConversation(c, viewer, conversationId),
      200,
      PRIVATE,
    );
  },
});
