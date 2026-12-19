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
      "Approve a submission: publish the new record, or apply the proposed edit. A new record whose author asked for a later publication time is booked for that time instead (or held, when the time has passed) unless `publishNow` is set",
    request: {
      params: idParams,
      query: z.object({
        /** Publish a new record now even though its author asked for a later time. */
        publishNow: z.enum(["true", "false"]).optional(),
      }),
    },
    responses: decisionResponses,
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
      });

      return c.json({ id: decided.id, status: decided.status }, 200);
    } catch (error) {
      return decisionError(error);
    }
  },
});
