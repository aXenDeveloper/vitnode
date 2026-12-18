import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_roles } from "@/database/roles";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { resolveRoleNames } from "@/lib/resolve-role-names";

import { roleAdminColumns, roleAdminSchema } from "../lib/role-read";

export const showRoleAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canView,
  route: {
    method: "get",
    description: "Get a single role by id (Admin only)",
    path: "/{id}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: roleAdminSchema,
          },
        },
        description: "Role found",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
        description: "Role not found",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const roleId = Number(id);
    if (!Number.isInteger(roleId)) {
      return c.json({ error: "Role not found" }, 404);
    }

    const [role] = await c
      .get("db")
      .select(roleAdminColumns)
      .from(core_roles)
      .where(eq(core_roles.id, roleId))
      .limit(1);

    if (!role) {
      return c.json({ error: "Role not found" }, 404);
    }

    const names = await resolveRoleNames(c, [roleId]);
    return c.json({ ...role, name: names.get(roleId) ?? [] }, 200);
  },
});
