import { z } from "@hono/zod-openapi";

import type { AdminState } from "@/contracts";

import { buildRoute } from "@/api/builders";
import { manage } from "@/api/manage";
import { adminAction } from "@/contracts";
import { staffPermissions } from "@/staff-permissions";

export const adminStateRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.courses.manage,
  route: {
    method: "post",
    path: "/state",
    description:
      "Manage a draft, publish a version, assign access or review coursework.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: adminAction } },
      },
    },
    responses: {
      200: {
        description: "Course workspace for this administrator",
        content: {
          "application/json": {
            schema: z.custom<AdminState>().openapi({ type: "object" }),
          },
        },
      },
      400: { description: "The curriculum or action is incomplete" },
      403: {
        description: "The administrator lacks a required course permission",
      },
      404: { description: "Course, member or submission not found" },
      409: {
        description: "Draft or mark has changed. Reload before continuing.",
      },
    },
  },
  handler: async c =>
    c.json(await manage(c, c.req.valid("json")), 200, {
      "Cache-Control": "private, no-store",
    }),
});
