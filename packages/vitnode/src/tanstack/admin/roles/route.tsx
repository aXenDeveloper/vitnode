import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRoleGrantsParams } from "@/views/admin/views/core/users/role-grants/role-grants-api";
import type { AdminRolesParams } from "@/views/admin/views/core/users/roles/roles-query";

import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { adminRoleGrantsQuery } from "@/views/admin/views/core/users/role-grants/role-grants-api";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";
import { adminRolesQuery } from "./query";

export const ADMIN_ROLES_NAMESPACES = [
  "admin.global",
  "admin.role",
  "admin.role_automation",
  "ai_actions",
  "core.global",
] as const;

export interface AdminRolesRouteData {
  adminUserId: AdminIdentity;
  params: AdminRolesParams;
}

/** The Roles tab: the roles table. The tabs come from the layout. */
export const loadAdminRolesRoute = async ({
  adminAccess,
  params,
  queryClient,
}: AdminScreenContext & {
  params: AdminRolesParams;
}): Promise<AdminRolesRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.view);

  const adminUserId = adminIdentityOf(adminAccess);

  await queryClient.query({
    ...adminRolesQuery({ adminUserId, params }),
    staleTime: "static",
  });

  return { adminUserId, params };
};

/** The Roles page frame: the Roles / Promotions / Temporary roles tabs. */
export const loadAdminRolesLayout = ({
  adminAccess,
}: Pick<AdminScreenContext, "adminAccess">): void => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.view);
};

export interface AdminRoleGrantsRouteData {
  adminUserId: AdminIdentity;
  params: AdminRoleGrantsParams;
}

/** The Temporary roles tab. */
export const loadAdminRoleGrantsRoute = async ({
  adminAccess,
  params,
  queryClient,
}: AdminScreenContext & {
  params: AdminRoleGrantsParams;
}): Promise<AdminRoleGrantsRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.temporary);
  const adminUserId = adminIdentityOf(adminAccess);
  await queryClient.query({
    ...adminRoleGrantsQuery({ adminUserId, params }),
    staleTime: "static",
  });

  return { adminUserId, params };
};
