import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { manifest } from "@/manifest";

import { resolveStaffEdges } from "../lib/resolve-staff-edges";
import { tableByType } from "../lib/staff-entry";
import {
  permissionsStaffArgsSchema,
  staffEntryNotFound,
  staffEntryParams,
  staffEntrySchema,
  staffPermissionModuleByType,
} from "../staff.schema";

export const showPermissionsStaffAdminRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Get a single staff entry with its granted permissions (Admin only)",
    path: "/entry/{type}/{id}",
    request: {
      params: staffEntryParams,
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: staffEntrySchema.extend({
              permissions: z.array(permissionsStaffArgsSchema),
            }),
          },
        },
        description: "Staff entry",
      },
      403: {
        description: "Access Denied",
      },
      404: staffEntryNotFound,
    },
  },
  handler: async c => {
    const { type, id } = c.req.valid("param");
    await assertStaffPermission(c, {
      type: "admin",
      plugin: manifest.id,
      module: staffPermissionModuleByType[type],
      permission: "can_edit",
    });

    const entryId = Number(id);
    if (!Number.isInteger(entryId)) {
      return c.json({ error: "Staff entry not found" }, 404);
    }

    const table = tableByType[type];
    const [entry] = await c
      .get("db")
      .select({
        id: table.id,
        roleId: table.roleId,
        userId: table.userId,
        createdAt: table.createdAt,
        updatedAt: table.updatedAt,
        unrestricted: table.unrestricted,
        permissions: table.permissions,
        protected: table.protected,
      })
      .from(table)
      .where(eq(table.id, entryId))
      .limit(1);

    if (!entry) {
      return c.json({ error: "Staff entry not found" }, 404);
    }

    const [resolved] = await resolveStaffEdges(c, [entry]);

    return c.json(
      {
        ...resolved,
        permissions: entry.permissions ?? [],
      },
      200,
    );
  },
});
