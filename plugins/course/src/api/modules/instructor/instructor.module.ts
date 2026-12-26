import { z } from "@hono/zod-openapi";

import type { AdminState } from "@/contracts";

import { buildModule, buildRoute } from "@/api/builders";
import { manage } from "@/api/manage";
import { adminAction } from "@/contracts";

const instructorState = buildRoute({
  route: {
    method: "post",
    path: "/state",
    description:
      "Use a member's course assignments and teaching role to manage their own classes.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: adminAction } },
      },
    },
    responses: {
      200: {
        description: "Authorized teaching workspace",
        content: {
          "application/json": {
            schema: z.custom<AdminState>().openapi({ type: "object" }),
          },
        },
      },
      400: { description: "Check the activity or team assignment" },
      401: { description: "Sign in to teach" },
      403: {
        description: "This assignment cannot perform the requested action",
      },
      404: { description: "Course, member or assignment not found" },
      409: { description: "The draft or submission changed" },
    },
  },
  handler: async c =>
    c.json(await manage(c, c.req.valid("json"), "instructor"), 200, {
      "Cache-Control": "private, no-store",
    }),
});

/** Member-session teaching module. Access is resolved again for every course operation. */
export const instructorModule = buildModule({
  name: "instructor",
  routes: [instructorState],
});
