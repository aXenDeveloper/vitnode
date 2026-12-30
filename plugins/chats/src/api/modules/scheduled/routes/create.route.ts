import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { publishConversation } from "@/api/lib/publish";
import { scheduleMessage, toScheduled } from "@/api/lib/scheduled";
import { requireViewer } from "@/api/lib/viewer";
import { zodBody, zodScheduledMessage } from "@/contract/messages";

const zodId = z.number().int().positive();

export const createScheduledRoute = buildRoute({
  route: {
    method: "post",
    path: "/{conversationId}",
    description:
      "Schedule a message. `sendAt` is an instant; `timeZone` is only kept to show it the way it was picked",
    request: {
      params: z.object({ conversationId: z.coerce.number().int().positive() }),
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              body: zodBody,
              fileIds: z.array(zodId).max(10).optional(),
              replyToId: zodId.nullish(),
              sendAt: z.iso.datetime({ offset: true }),
              timeZone: z.string().min(1).max(64),
            }),
          },
        },
      },
    },
    responses: { ...REFUSALS, 201: json(zodScheduledMessage, "Waiting") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { conversationId } = c.req.valid("param");
    const row = await scheduleMessage(
      c,
      viewer,
      conversationId,
      c.req.valid("json"),
    );
    publishConversation(c, [viewer.id], conversationId);
    const [scheduled] = await toScheduled(c.get("db"), [row]);

    return c.json(scheduled, 201, PRIVATE);
  },
});
