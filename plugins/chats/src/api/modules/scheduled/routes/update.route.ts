import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { zodIdParam } from "@/api/lib/params";
import { publishConversation } from "@/api/lib/publish";
import { editScheduled, toScheduled } from "@/api/lib/scheduled";
import { requireViewer } from "@/api/lib/viewer";
import { zodBody, zodScheduledMessage } from "@/contract/messages";

export const updateScheduledRoute = buildRoute({
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Change a scheduled message before it goes out. `conflict` when it was sent or changed meanwhile",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              body: zodBody.optional(),
              sendAt: z.iso.datetime({ offset: true }).optional(),
              timeZone: z.string().min(1).max(64).optional(),
              version: z.number().int(),
            }),
          },
        },
      },
    },
    responses: { ...REFUSALS, 200: json(zodScheduledMessage, "Still waiting") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const row = await editScheduled(
      c,
      viewer,
      c.req.valid("param").id,
      c.req.valid("json"),
    );
    publishConversation(c, [viewer.id], row.conversationId);
    const [scheduled] = await toScheduled(c.get("db"), [row]);

    return c.json(scheduled, 200, PRIVATE);
  },
});
