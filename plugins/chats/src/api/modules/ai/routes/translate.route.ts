import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { translateMessages } from "@/api/lib/ai/translate";
import { json, PRIVATE, REFUSALS, zodChatsError } from "@/api/lib/errors";
import { requireViewer } from "@/api/lib/viewer";
import { zodTranslateRequest, zodTranslateResponse } from "@/contract/ai";

export const translateRoute = buildRoute({
  route: {
    method: "post",
    path: "/{conversationId}/translate",
    description:
      "Translates messages for the member. The body names messages; their text is read on the server.",
    request: {
      params: z.object({
        conversationId: z.coerce.number().int().positive(),
      }),
      body: {
        content: { "application/json": { schema: zodTranslateRequest } },
        required: true,
      },
    },
    responses: {
      200: json(zodTranslateResponse, "One result per message asked for"),
      ...REFUSALS,
      503: json(zodChatsError, "AI is off, out of budget or not answering"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { conversationId } = c.req.valid("param");
    const translations = await translateMessages(c, {
      ...c.req.valid("json"),
      conversationId,
      viewer,
    });

    return c.json({ translations }, 200, PRIVATE);
  },
});
