import { z } from "@hono/zod-openapi";
import { eq, or, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { staffEntryAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { manifest } from "@/manifest";
import { json } from "@/modules/openapi";

import { tableByType } from "../lib/staff-entry";
import {
  assertNotOwnStaffEntry,
  assertStaffAssignableRole,
} from "../lib/staff-entry-guards";
import { staffPermissionModuleByType, staffTypeSchema } from "../staff.schema";

export const createStaffAdminRoute = buildRoute({
  confirmIdentity: true,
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
              .refine(
                value => Boolean(value.roleId) !== Boolean(value.userId),
                { message: "Provide exactly one of roleId or userId" },
              ),
          },
        },
      },
    },
    responses: {
      201: json(z.object({ id: z.number() }), "Staff entry created"),
      400: {
        description: "The default and guest roles cannot be given staff access",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        description: "Role not found",
      },
      409: json(z.object({ error: z.string() }), "Staff entry already exists"),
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

    const label = await staffEntryAuditLabel(c, { roleId, userId });
    const holder = roleId ? `role:${roleId}` : `user:${String(userId)}`;
    const created = await c.get("db").transaction(async tx => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`staff-entry:${type}:${holder}`}))`,
      );
      const [existing] = await tx
        .select({ id: table.id })
        .from(table)
        .where(
          or(
            roleId ? eq(table.roleId, roleId) : undefined,
            userId ? eq(table.userId, userId) : undefined,
          ),
        )
        .limit(1);
      if (existing) return null;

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
    if (!created) return c.json({ error: "Staff entry already exists" }, 409);

    await invalidateAllStaffPermissions(c);

    return c.json({ id: created.id }, 201);
  },
});
