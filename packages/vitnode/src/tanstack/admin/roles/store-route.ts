import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRolePurchasesParams } from "@/views/admin/views/core/users/role-store/role-store-api";

import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import {
  adminRolePackagesQuery,
  adminRolePurchasesQuery,
} from "@/views/admin/views/core/users/role-store/role-store-api";
import { adminRoleStoreStatusQuery } from "@/views/admin/views/core/users/role-store/role-store-status";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export interface AdminRoleStoreRouteData {
  adminUserId: AdminIdentity;
  params: AdminRolePurchasesParams;
}

/**
 * The Store tab: packages and purchases. Warms the status too, which decides
 * whether the tab explains how to connect a payment provider instead.
 */
export const loadAdminRoleStoreRoute = async ({
  adminAccess,
  params,
  queryClient,
}: AdminScreenContext & {
  params: AdminRolePurchasesParams;
}): Promise<AdminRoleStoreRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.store);
  const adminUserId = adminIdentityOf(adminAccess);
  const status = await queryClient.query({
    ...adminRoleStoreStatusQuery(adminUserId),
    staleTime: "static",
  });
  if (status.enabled) {
    await Promise.all([
      queryClient.query({
        ...adminRolePackagesQuery(adminUserId),
        staleTime: "static",
      }),
      queryClient.query({
        ...adminRolePurchasesQuery({ adminUserId, params }),
        staleTime: "static",
      }),
    ]);
  }

  return { adminUserId, params };
};
