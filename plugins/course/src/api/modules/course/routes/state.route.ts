import { z } from "@hono/zod-openapi";

import type { LearnerState } from "@/contracts";

import { buildRoute } from "@/api/builders";
import { learn } from "@/api/learn";
import { learnerAction } from "@/contracts";

export const courseStateRoute = buildRoute({
  route: {
    method: "post",
    path: "/state",
    description:
      "Browse, enroll, practice and resume work on the member's assigned edition.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: learnerAction } },
      },
    },
    responses: {
      200: {
        description: "Authorized learning state without private answer keys",
        content: {
          "application/json": {
            schema: z.custom<LearnerState>().openapi({ type: "object" }),
          },
        },
      },
      400: { description: "The requested action is not available" },
      401: { description: "Sign in to save progress" },
      403: { description: "Access denied" },
      404: { description: "The course or activity is unavailable" },
      409: { description: "Attempt changed. Refresh the activity." },
      429: { description: "The hint limit has been reached" },
    },
  },
  handler: async c =>
    c.json(await learn(c, c.req.valid("json")), 200, {
      "Cache-Control": "private, no-store",
    }),
});
