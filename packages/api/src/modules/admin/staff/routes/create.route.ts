import { z } from "@hono/zod-openapi";
import { eq, or } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { assertRecentAdminAuth } from "@/lib/admin-recent-auth";
import { staffEntryAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { manifest } from "@/manifest";

import { staffEntryAccess } from "../lib/staff-entry-access";
import {
  assertNotOwnStaffEntry,
  assertStaffAssignableRole,
} from "../lib/staff-entry-guards";
import { staffPermissionModuleByType, staffTypeSchema } from "../staff.schema";

const tableByType = {
  admin: core_admin_permissions,
  moderator: core_moderators_permissions,
} as const;

export const createStaffAdminRoute = buildRoute({
  adminAccess: staffEntryAccess("staff.create-entry", "can_create"),
  route: {
    method: "post",
    description: "Create a staff entry for a role or a user (Admin only)",
    path: "/entry/{type}",
    request: {
      params: z.object({
        type: staffTypeSchema,
      }),
      body: {
        content: {
          "application/json": {
            schema: z
              .object({
                roleId: z.number().nullable().optional(),
                userId: z.number().nullable().optional(),
              })
              // Exactly one of role/user must be provided.
              .refine(
                value => Boolean(value.roleId) !== Boolean(value.userId),
                { message: "Provide exactly one of roleId or userId" },
              ),
          },
        },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({ id: z.number() }),
          },
        },
        description: "Staff entry created",
      },
      400: {
        description: "The default and guest roles cannot be given staff access",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        description: "Role not found",
      },
      409: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "Staff entry already exists",
      },
    },
  },
  handler: async c => {
    const { type } = c.req.valid("param");
    await assertStaffPermission(c, {
      type: "admin",
      plugin: manifest.id,
      module: staffPermissionModuleByType[type],
      permission: "can_create",
    });

    const { roleId, userId } = c.req.valid("json");
    const table = tableByType[type];

    await assertNotOwnStaffEntry(
      c,
      { roleId, userId },
      "You cannot create a staff entry that governs your own access.",
    );

    if (roleId) {
      await assertStaffAssignableRole(c, roleId);
    }

    // Prevent assigning the same role/user twice.
    const [existing] = await c
      .get("db")
      .select({ id: table.id })
      .from(table)
      .where(
        or(
          roleId ? eq(table.roleId, roleId) : undefined,
          userId ? eq(table.userId, userId) : undefined,
        ),
      )
      .limit(1);

    if (existing) {
      return c.json({ error: "Staff entry already exists" }, 409);
    }

    await assertRecentAdminAuth(c);

    const label = await staffEntryAuditLabel(c, { roleId, userId });
    const created = await c.get("db").transaction(async tx => {
      const [inserted] = await tx
        .insert(table)
        .values({
          roleId: roleId ?? null,
          userId: userId ?? null,
        })
        .returning({ id: table.id });

      await writeAuditLog(
        c,
        {
          action: `${type}_permissions.created`,
          metadata: roleId ? { roleId } : { userId },
          target: { id: inserted.id, label, type: "staff_entry" },
        },
        tx,
      );

      return inserted;
    });

    await invalidateAllStaffPermissions(c);

    return c.json({ id: created.id }, 201);
  },
});
