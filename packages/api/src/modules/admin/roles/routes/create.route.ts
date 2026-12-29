import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { roleCreatedEvent } from "@/events/roles";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { insertRole } from "../lib/insert-role";
import { zodNewRoleSettingsSchema, zodRoleNameSchema } from "../roles.schema";

export const zodCreateRoleAdminSchema = z.object({
  name: zodRoleNameSchema,
  ...zodNewRoleSettingsSchema.shape,
});

export const createRoleAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canCreate,
  route: {
    method: "post",
    description: "Create a new role (Admin only)",
    path: "/create",
    request: {
      body: jsonBody(zodCreateRoleAdminSchema),
    },
    responses: {
      201: json(z.object({ id: z.number() }), "Role created"),
      403: {
        description: "Access Denied",
      },
    },
  },
  handler: async c => {
    const { name, ...settings } = c.req.valid("json");

    const role = await c
      .get("db")
      .transaction(async tx => await insertRole(c, tx, { name, settings }));

    await c.get("events").emit(roleCreatedEvent, { roleId: role.id });

    return c.json({ id: role.id }, 201);
  },
});
