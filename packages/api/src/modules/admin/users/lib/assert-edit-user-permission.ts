import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type {
  PermissionsStaffArgs,
  PermissionStaffType,
  StaffPermissionSet,
} from "@/lib/permission-staff";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import {
  assertStaffPermission,
  isStaff,
  loadStaffPermissionsOfUsers,
  resolveStaffPermissions,
} from "@/lib/check-staff-permission";
import { hasStaffPermission } from "@/lib/staff-permission";
import { manifest } from "@/manifest";
import { readRunningPrimaryGrant } from "@/models/role-grants";
import { staffGrantsWithinCeiling } from "@/modules/admin/staff/lib/scoped-grants";

const STAFF_TYPES: PermissionStaffType[] = ["admin", "moderator"];

interface StaffGrant {
  permissions: PermissionsStaffArgs[];
  unrestricted: boolean;
}

interface RoleStaffGrants {
  admin: StaffGrant[];
  moderator: StaffGrant[];
  root: boolean;
}

const forbidden = () => new HTTPException(403, { message: "Forbidden" });

const assertCanEditAdmin = async (c: Context): Promise<void> => {
  await assertStaffPermission(c, {
    type: "admin",
    plugin: manifest.id,
    module: "users",
    permission: "can_edit_admin",
  });
};

const loadTargetUser = async (c: Context, userId: number) => {
  const [target] = await c
    .get("db")
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!target) throw new HTTPException(404, { message: "User not found" });

  return target;
};

const assertTargetWithinCallerCeiling = async (
  c: Context,
  userId: number,
  staffTypes: PermissionStaffType[],
): Promise<void> => {
  const caller = c.get("admin")?.user;
  if (!caller) throw forbidden();

  const callerAdmin = await resolveStaffPermissions(c, {
    type: "admin",
    user: caller,
  });
  if (callerAdmin.root) return;

  const target = await loadTargetUser(c, userId);
  for (const type of staffTypes) {
    const [held, targetSet] = await Promise.all([
      type === "admin"
        ? callerAdmin
        : resolveStaffPermissions(c, { type, user: caller }),
      resolveStaffPermissions(c, { type, user: target }),
    ]);

    if (
      targetSet.root ||
      !staffGrantsWithinCeiling(targetSet.permissions, held.permissions)
    ) {
      throw forbidden();
    }
  }
};

/**
 * Stops the request unless the admin may act on this member: staff need
 * `users.can_edit_admin` and a target within the caller's own permissions. The
 * role waiting under a temporary primary role counts, because it comes back
 * when the grant ends.
 *
 * @throws {HTTPException} `403` when the target is out of reach.
 */
export const assertCanEditAdminTarget = async (
  c: Context,
  userId: number,
): Promise<void> => {
  const waiting = await readRunningPrimaryGrant(c.get("db"), userId);
  if (waiting?.previousRoleId) {
    await assertCanAssignRoles(c, [waiting.previousRoleId]);
  }

  const staffByType = await Promise.all(
    STAFF_TYPES.map(async type => await isStaff(c, { type, userId })),
  );
  const staffTypes = STAFF_TYPES.filter((_, index) => staffByType[index]);
  if (staffTypes.length === 0) return;

  await assertCanEditAdmin(c);
  await assertTargetWithinCallerCeiling(c, userId, staffTypes);
};

/**
 * {@link assertCanEditAdminTarget} for the staff reached at once through a role
 * they hold, in one read per staff type. Root members are skipped: nothing a
 * role carries reaches them. Inside a write pass its transaction as `db`.
 */
export const assertStaffMembersWithinCallerCeiling = async (
  c: Context,
  userIds: readonly number[],
  db: Pick<Context["var"]["db"], "select"> = c.get("db"),
): Promise<void> => {
  if (userIds.length === 0) return;
  const caller = c.get("admin")?.user;
  if (!caller) throw forbidden();

  for (const type of STAFF_TYPES) {
    const [held, sets] = await Promise.all([
      resolveStaffPermissions(c, { type, user: caller }),
      loadStaffPermissionsOfUsers(c, { type, userIds }, db),
    ]);
    if (held.root) return;
    const staff = [...sets.values()].filter(set => set.staff && !set.root);
    if (staff.length === 0) continue;

    await assertCanEditAdmin(c);
    if (
      !staff.every(set =>
        staffGrantsWithinCeiling(set.permissions, held.permissions),
      )
    ) {
      throw forbidden();
    }
  }
};

const loadRoleStaffGrants = async (
  c: Context,
  roleIds: number[],
): Promise<RoleStaffGrants> => {
  const db = c.get("db");

  const [rootRoles, admin, moderator] = await Promise.all([
    db
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(and(inArray(core_roles.id, roleIds), eq(core_roles.root, true)))
      .limit(1),
    db
      .select({
        permissions: core_admin_permissions.permissions,
        unrestricted: core_admin_permissions.unrestricted,
      })
      .from(core_admin_permissions)
      .where(inArray(core_admin_permissions.roleId, roleIds)),
    db
      .select({
        permissions: core_moderators_permissions.permissions,
        unrestricted: core_moderators_permissions.unrestricted,
      })
      .from(core_moderators_permissions)
      .where(inArray(core_moderators_permissions.roleId, roleIds)),
  ]);

  return { admin, moderator, root: rootRoles.length > 0 };
};

const grantsStaffAccess = (grants: RoleStaffGrants): boolean =>
  grants.root || grants.admin.length > 0 || grants.moderator.length > 0;

const holdsEveryGrant = (
  holder: StaffPermissionSet,
  grants: StaffGrant[],
): boolean =>
  holder.root ||
  grants.every(
    grant =>
      !grant.unrestricted &&
      grant.permissions.every(permission =>
        hasStaffPermission(holder, permission),
      ),
  );

const assertCallerHoldsGrants = async (
  c: Context,
  grants: RoleStaffGrants,
): Promise<void> => {
  const caller = c.get("admin")?.user;
  if (!caller) throw forbidden();

  const callerAdmin = await resolveStaffPermissions(c, {
    type: "admin",
    user: caller,
  });
  if (callerAdmin.root) return;

  if (grants.root || !holdsEveryGrant(callerAdmin, grants.admin)) {
    throw forbidden();
  }

  if (grants.moderator.length === 0) return;

  const callerModerator = await resolveStaffPermissions(c, {
    type: "moderator",
    user: caller,
  });
  if (!holdsEveryGrant(callerModerator, grants.moderator)) {
    throw forbidden();
  }
};

export const assertCanAssignRoles = async (
  c: Context,
  roleIds: number[],
): Promise<void> => {
  const unique = [...new Set(roleIds)];
  if (unique.length === 0) return;

  const grants = await loadRoleStaffGrants(c, unique);
  if (!grantsStaffAccess(grants)) return;

  await assertCanEditAdmin(c);
  await assertCallerHoldsGrants(c, grants);
};

export const assertCanAssignPrimaryRole = async (
  c: Context,
  roleId: number,
): Promise<void> => {
  await assertCanAssignRoles(c, [roleId]);
};
