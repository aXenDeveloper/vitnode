import type { PluginRouteTranslator } from "@/routing";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRoleGrantsParams } from "@/views/admin/views/core/users/role-grants/role-grants-api";
import type { AdminRolesParams } from "@/views/admin/views/core/users/roles/roles-query";

import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { adminRoleGrantsQuery } from "@/views/admin/views/core/users/role-grants/role-grants-api";
import { adminRoleStoreStatusQuery } from "@/views/admin/views/core/users/role-store/role-store-status";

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

/** The Roles tab: the roles table. Its title and tabs come from the layout. */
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

export interface AdminRolesLayoutData {
  adminUserId: AdminIdentity;
  description: string;
  title: string;
}

/**
 * The Roles page frame: title and the Roles / Promotions / Temporary roles /
 * Store tabs. Warms the store status, which decides whether Store shows.
 */
export const loadAdminRolesLayout = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminRolesLayoutData> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.view);
  const adminUserId = adminIdentityOf(adminAccess);
  await queryClient.query({
    ...adminRoleStoreStatusQuery(adminUserId),
    staleTime: "static",
  });

  return {
    adminUserId,
    description: t("admin.role.list.desc"),
    title: t("admin.global.nav.users.roles"),
  };
};

/** The Temporary roles tab. */
export const loadAdminRoleGrantsRoute = async ({
  adminAccess,
  params,
  queryClient,
}: AdminScreenContext & {
  params: AdminRoleGrantsParams;
}): Promise<{ adminUserId: AdminIdentity; params: AdminRoleGrantsParams }> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.temporary);
  const adminUserId = adminIdentityOf(adminAccess);
  await queryClient.query({
    ...adminRoleGrantsQuery({ adminUserId, params }),
    staleTime: "static",
  });

  return { adminUserId, params };
};
