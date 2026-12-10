import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import {
  adminPromotionCriteriaQuery,
  adminPromotionRulesQuery,
} from "@/views/admin/views/core/users/role-promotions/role-promotions-api";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export interface AdminRolePromotionsRouteData {
  adminUserId: AdminIdentity;
}

/** The Promotions tab: warms the rules and the condition types. */
export const loadAdminRolePromotionsRoute = async ({
  adminAccess,
  queryClient,
}: AdminScreenContext): Promise<AdminRolePromotionsRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.promotions);
  const adminUserId = adminIdentityOf(adminAccess);
  await Promise.all([
    queryClient.query({
      ...adminPromotionRulesQuery(adminUserId),
      staleTime: "static",
    }),
    queryClient.query({
      ...adminPromotionCriteriaQuery(adminUserId),
      staleTime: "static",
    }),
  ]);

  return { adminUserId };
};
