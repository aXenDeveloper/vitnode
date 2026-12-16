import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { assertRecentAdminAuth } from "@/lib/admin-recent-auth";
import {
  staffEntryAuditLabel,
  staffGrantsAuditDelta,
} from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { manifest } from "@/manifest";

import { staffEntryAccess } from "../lib/staff-entry-access";
import {
  assertCanManageStaffEntry,
  assertNotOwnStaffEntry,
} from "../lib/staff-entry-guards";
import { staffPermissionModuleByType, staffTypeSchema } from "../staff.schema";

const tableByType = {
  admin: core_admin_permissions,
  moderator: core_moderators_permissions,
} as const;

export const deleteStaffAdminRoute = buildRoute({
  adminAccess: staffEntryAccess("staff.delete-entry", "can_delete"),
  route: {
    method: "delete",
    description: "Remove a staff entry (Admin only)",
    path: "/entry/{type}/{id}",
    request: {
      params: z.object({
        type: staffTypeSchema,
        id: z.string().openapi({ example: "1" }),
      }),
    },
    responses: {
      200: {
        description: "Staff entry removed",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "Staff entry not found",
      },
    },
  },
  handler: async c => {
    const { type, id } = c.req.valid("param");
    await assertStaffPermission(c, {
      type: "admin",
      plugin: manifest.id,
      module: staffPermissionModuleByType[type],
      permission: "can_delete",
    });

    const entryId = Number(id);
    if (!Number.isInteger(entryId)) {
      return c.json({ error: "Staff entry not found" }, 404);
    }

    const table = tableByType[type];
    const [entry] = await c
      .get("db")
      .select({
        protected: table.protected,
        userId: table.userId,
        roleId: table.roleId,
        unrestricted: table.unrestricted,
        permissions: table.permissions,
      })
      .from(table)
      .where(eq(table.id, entryId))
      .limit(1);

    if (!entry) {
      return c.json({ error: "Staff entry not found" }, 404);
    }
    // Protected entries are managed by the system and cannot be removed.
    if (entry.protected) {
      throw new HTTPException(403, { message: "Forbidden" });
    }

    // An admin cannot remove the entry that governs their own access - their own
    // user entry or an entry for any role they belong to (primary or secondary).
    await assertNotOwnStaffEntry(
      c,
      entry,
      "You cannot remove your own staff permissions.",
    );
    await assertCanManageStaffEntry(c, { type, entry });
    await assertRecentAdminAuth(c);

    const label = await staffEntryAuditLabel(c, entry);
    await c.get("db").transaction(async tx => {
      await tx.delete(table).where(eq(table.id, entryId));
      await writeAuditLog(
        c,
        {
          action: `${type}_permissions.deleted`,
          metadata: {
            revoked: entry.unrestricted
              ? ["*"]
              : staffGrantsAuditDelta(entry.permissions, []).revoked,
            ...(entry.roleId === null
              ? { userId: entry.userId }
              : { roleId: entry.roleId }),
          },
          target: { id: entryId, label, type: "staff_entry" },
        },
        tx,
      );
    });

    await invalidateAllStaffPermissions(c);

    return c.body(null, 200);
  },
});
