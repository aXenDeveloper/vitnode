import type { ResolvedRoleName } from "@/lib/resolve-role-names";

export interface RoleUsersCount {
  roleId: number;
  total: number;
}

/**
 * Adds each role's translated name, its member count and whether it grants
 * staff access. Keeps the page's role order.
 */
export const withRolesAdminListFields = <TRole extends { id: number }>({
  adminRoleIds,
  names,
  roles,
  userCounts,
}: {
  /** Nullable because the column is: a `null` simply matches no role. */
  adminRoleIds: ReadonlySet<null | number>;
  names: ReadonlyMap<number, ResolvedRoleName[]>;
  roles: readonly TRole[];
  userCounts: readonly RoleUsersCount[];
}) => {
  const usersCountByRoleId = new Map<number, number>();
  for (const item of userCounts) {
    usersCountByRoleId.set(
      item.roleId,
      (usersCountByRoleId.get(item.roleId) ?? 0) + item.total,
    );
  }

  return roles.map(role => ({
    ...role,
    name: names.get(role.id) ?? [],
    usersCount: usersCountByRoleId.get(role.id) ?? 0,
    grantsAdmin: adminRoleIds.has(role.id),
  }));
};
