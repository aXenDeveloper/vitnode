import type { Context } from "hono";

import type { AdminAccessPolicy } from "@/lib/admin-access";

import { requireAdminUser } from "@/lib/admin-access";
import {
  assertStaffPermission,
  resolveStaffPermissions,
} from "@/lib/check-staff-permission";
import { hasStaffPermission } from "@/lib/staff-permission";
import { manifest } from "@/manifest";

import { staffPermissionModuleByType } from "../staff.schema";

type StaffEntryAction = "can_create" | "can_delete" | "can_edit";

/**
 * A staff entry route's policy: the validated `type` (`admin` or
 * `moderator`) picks the module, `staff_admins` or `staff_moderators`, and
 * the action picks the permission. The handler keeps its own target,
 * self-edit, assignability and privilege checks.
 */
export const staffEntryAccess = (
  id: string,
  action: StaffEntryAction,
): AdminAccessPolicy => ({
  authorize: async (c: Context) => {
    const { type } = c.req.valid("param" as never) as {
      type: "admin" | "moderator";
    };
    await assertStaffPermission(c, {
      module: staffPermissionModuleByType[type],
      permission: action,
      plugin: manifest.id,
      type: "admin",
    });

    return true;
  },
  id,
  kind: "custom",
});

const CATALOG_READERS = [
  { module: "staff_admins", permission: "can_create" },
  { module: "staff_admins", permission: "can_edit" },
  { module: "staff_moderators", permission: "can_create" },
  { module: "staff_moderators", permission: "can_edit" },
] as const;

/**
 * The permission catalog feeds the staff editor only, so only an
 * administrator who can create or edit staff entries reads it.
 */
export const staffPermissionCatalogAccess: AdminAccessPolicy = {
  authorize: async (c: Context) => {
    const permissions = await resolveStaffPermissions(c, {
      type: "admin",
      user: requireAdminUser(c),
    });

    return CATALOG_READERS.some(reader =>
      hasStaffPermission(permissions, { plugin: manifest.id, ...reader }),
    );
  },
  id: "staff.permission-catalog",
  kind: "custom",
};
