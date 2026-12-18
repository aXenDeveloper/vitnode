import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  staffEntryAuditLabel,
  staffGrantsAuditDelta,
} from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { manifest } from "@/manifest";

import { findMutableStaffEntry } from "../lib/staff-entry";
import {
  assertCanManageStaffEntry,
  assertNotOwnStaffEntry,
} from "../lib/staff-entry-guards";
import {
  staffEntryNotFound,
  staffEntryParams,
  staffPermissionModuleByType,
} from "../staff.schema";

export const deleteStaffAdminRoute = buildRoute({
  confirmIdentity: true,
  route: {
    method: "delete",
    description: "Remove a staff entry (Admin only)",
    path: "/entry/{type}/{id}",
    request: {
      params: staffEntryParams,
    },
    responses: {
      200: {
        description: "Staff entry removed",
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
      permission: "can_delete",
    });

    const found = await findMutableStaffEntry(c, type, id);
    if (!found) return c.json({ error: "Staff entry not found" }, 404);
    const { entry, table, entryId } = found;

    // An admin cannot remove the entry that governs their own access - their own
    // user entry or an entry for any role they belong to (primary or secondary).
    await assertNotOwnStaffEntry(
      c,
      entry,
      "You cannot remove your own staff permissions.",
    );
    await assertCanManageStaffEntry(c, { type, entry });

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
