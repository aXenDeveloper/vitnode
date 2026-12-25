import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import {
  deleteSummary,
  readSummary,
  summarizeUnread,
} from "@/api/lib/ai/summarize";
import { json, PRIVATE, REFUSALS, zodChatsError } from "@/api/lib/errors";
import { requireViewer } from "@/api/lib/viewer";
import { zodSummarizeRequest, zodSummary } from "@/contract/ai";

const zodId = z.coerce.number().int().positive();
const zodParams = z.object({ conversationId: zodId });

export const createSummaryRoute = buildRoute({
  route: {
    method: "post",
    path: "/{conversationId}/summary",
    description:
      "Summarizes the member's unread messages up to now. Never marks anything as read.",
    request: {
      params: zodParams,
      body: {
        content: { "application/json": { schema: zodSummarizeRequest } },
        required: true,
      },
    },
    responses: {
      200: json(zodSummary, "The summary, only for this member"),
      ...REFUSALS,
      503: json(zodChatsError, "AI is off, out of budget or not answering"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { conversationId } = c.req.valid("param");
    const { afterSequence, locale } = c.req.valid("json");
    const summary = await summarizeUnread(c, {
      afterSequence,
      conversationId,
      locale,
      viewer,
    });

    return c.json(summary, 200, PRIVATE);
  },
});

export const readSummaryRoute = buildRoute({
  route: {
    method: "get",
    path: "/{conversationId}/summary",
    description:
      "The member's stored summary from this unread boundary, while it still holds.",
    request: {
      params: zodParams,
      query: z.object({
        afterSequence: z.coerce.number().int().min(0),
        locale: z.string().min(2).max(32),
      }),
    },
    responses: {
      200: json(z.object({ summary: zodSummary.nullable() }), "The summary"),
      ...REFUSALS,
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { conversationId } = c.req.valid("param");
    const { afterSequence, locale } = c.req.valid("query");
    const summary = await readSummary(c, {
      afterSequence,
      conversationId,
      locale,
      viewer,
    });

    return c.json({ summary }, 200, PRIVATE);
  },
});

export const deleteSummaryRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{conversationId}/summary/{id}",
    description: "Dismisses one of the member's own summaries.",
    request: { params: zodParams.extend({ id: zodId }) },
    responses: { 204: { description: "Gone" }, ...REFUSALS },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { conversationId, id } = c.req.valid("param");
    await deleteSummary(c, { conversationId, id, viewer });

    return c.body(null, 204, PRIVATE);
  },
});
