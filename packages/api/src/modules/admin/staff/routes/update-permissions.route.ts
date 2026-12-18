import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { buildRoute } from "@/builders";
import { auditDiff } from "@/lib/audit/diff";
import {
  staffEntryAuditLabel,
  staffGrantsAuditDelta,
} from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { manifest } from "@/manifest";

import { sanitizeStaffGrants } from "../lib/scoped-grants";
import { findMutableStaffEntry } from "../lib/staff-entry";
import {
  assertNotOwnStaffEntry,
  assertStaffAssignableRole,
  assertWithinStaffPrivilegeCeiling,
} from "../lib/staff-entry-guards";
import {
  staffEntryNotFound,
  staffEntryParams,
  staffGrantIssueSchema,
  staffPermissionModuleByType,
  staffPermissionsSchema,
} from "../staff.schema";

export const updatePermissionsStaffAdminRoute = buildRoute({
  confirmIdentity: true,
  route: {
    method: "patch",
    description: "Update the granted permissions of a staff entry (Admin only)",
    path: "/entry/{type}/{id}",
    request: {
      params: staffEntryParams,
      body: {
        content: {
          "application/json": {
            schema: staffPermissionsSchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: staffPermissionsSchema,
          },
        },
        description: "Updated permissions",
      },
      400: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
              issues: z.array(staffGrantIssueSchema),
            }),
          },
        },
        description:
          "A scope is missing, malformed, names unknown resources, or is wider than its dependency's. The default and guest roles cannot be given staff access either",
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

    const { unrestricted, permissions } = c.req.valid("json");

    const found = await findMutableStaffEntry(c, type, id);
    if (!found) return c.json({ error: "Staff entry not found" }, 404);
    const { entry, table, entryId } = found;

    await assertNotOwnStaffEntry(
      c,
      entry,
      "You cannot edit your own staff permissions.",
    );

    if (entry.roleId != null) {
      await assertStaffAssignableRole(c, entry.roleId);
    }

    await assertWithinStaffPrivilegeCeiling(c, {
      type,
      current: {
        unrestricted: entry.unrestricted,
        permissions: entry.permissions,
      },
      requested: { unrestricted, permissions },
    });

    const sanitized: PermissionsStaffArgs[] = unrestricted
      ? []
      : await sanitizeStaffGrants(c, { permissions, type });

    const label = await staffEntryAuditLabel(c, entry);
    const updated = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .update(table)
        .set({ unrestricted, permissions: sanitized })
        .where(eq(table.id, entryId))
        .returning({ id: table.id });
      if (!row) return null;

      // The grants that moved, never the whole list: what an auditor asks is
      // "who was given what, and by whom".
      const delta = staffGrantsAuditDelta(entry.permissions, sanitized);
      const changes = auditDiff({
        after: { unrestricted },
        before: { unrestricted: entry.unrestricted },
      });
      if (changes || delta.granted.length > 0 || delta.revoked.length > 0) {
        await writeAuditLog(
          c,
          {
            action: `${type}_permissions.updated`,
            changes,
            metadata: {
              ...delta,
              ...(entry.roleId === null
                ? { userId: entry.userId }
                : { roleId: entry.roleId }),
            },
            target: { id: entryId, label, type: "staff_entry" },
          },
          tx,
        );
      }

      return row;
    });

    if (!updated) {
      return c.json({ error: "Staff entry not found" }, 404);
    }

    await invalidateAllStaffPermissions(c);

    return c.json({ unrestricted, permissions: sanitized }, 200);
  },
});
