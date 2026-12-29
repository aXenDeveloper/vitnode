import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { showContentSubmission } from "@/content/approvals/server/queue";
import { contentAuthorStanding } from "@/lib/moderation/sanctions/load";
import { json } from "@/modules/openapi";

import { decisionErrorSchema, idParams, itemSchema } from "../approvals.schema";
import { reviewableSubmission } from "../lib/approvals";

const detailSchema = itemSchema.extend({
  /** `false` for your own content that a sanction sent here. */
  canApprove: z.boolean(),
  baseValues: z.record(z.string(), z.unknown()).nullable(),
  current: z.record(z.string(), z.unknown()).nullable(),
  fields: z.array(z.object({ kind: z.string(), name: z.string() })),
  history: z.array(itemSchema),
  record: z.object({
    exists: z.boolean(),
    public: z.boolean(),
    slug: z.string().nullable(),
    url: z.string().nullable(),
  }),
  /** Names what was read; approving sends it back. */
  revision: z.string(),
  values: z.record(z.string(), z.unknown()),
});

export const showApprovalRoute = buildRoute({
  route: {
    method: "get",
    path: "/approvals/{id}",
    description:
      "One submission with the proposed values, the live record to compare with, and its history",
    request: { params: idParams },
    responses: {
      200: json(detailSchema, "The submission"),
      401: { description: "Sign in first" },
      403: { description: "Not a moderator" },
      404: json(decisionErrorSchema, "No such submission in your scope"),
    },
  },
  handler: async c => {
    const { moderator, row, types } = await reviewableSubmission(
      c,
      c.req.valid("param").id,
    );
    const canApprove =
      row.authorId !== moderator.user.id ||
      (row.requirement === null &&
        (await contentAuthorStanding(c, moderator.user.id)) === "allowed");

    return c.json(
      { ...(await showContentSubmission(c, row, types)), canApprove },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
