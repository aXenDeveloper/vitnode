import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { decideContentSubmission } from "@/content/approvals/server/decide";

import { decisionResponses, idParams } from "../approvals.schema";
import { decisionError, reviewableSubmission } from "../lib/approvals";

export const approveApprovalRoute = buildRoute({
  route: {
    method: "post",
    path: "/approvals/{id}/approve",
    description:
      "Approve a submission: publish the new record, or apply the proposed edit. A requested publication time is preserved unless publishNow is true. A new record that changed since `revision` was read answers 409 `stale`",
    request: {
      params: idParams,
      query: z.object({
        publishNow: z.enum(["true", "false"]).optional(),
      }),
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              /** `revision` of the submission as the moderator read it. */
              revision: z.string().min(1).max(100),
            }),
          },
        },
      },
    },
    responses: {
      ...decisionResponses,
      400: { description: "`revision` is missing" },
    },
  },
  handler: async c => {
    const { moderator, row } = await reviewableSubmission(
      c,
      c.req.valid("param").id,
    );

    try {
      const decided = await decideContentSubmission(c, {
        decision: "approve",
        id: row.id,
        publishNow: c.req.valid("query").publishNow === "true",
        reviewerId: moderator.user.id,
        revision: c.req.valid("json").revision,
      });

      return c.json({ id: decided.id, status: decided.status }, 200);
    } catch (error) {
      return decisionError(error);
    }
  },
});
