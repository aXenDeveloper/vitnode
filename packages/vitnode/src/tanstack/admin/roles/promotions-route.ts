import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminPromotionCriteria } from "@/views/admin/views/core/users/role-promotions/role-promotions-api";

import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import {
  adminPromotionCriteriaQuery,
  adminPromotionRulesQuery,
} from "@/views/admin/views/core/users/role-promotions/role-promotions-api";

import type { AdminScreenContext } from "../screen";

import { intlQueryOptions, MAX_NAMESPACES } from "../../i18n/query";
import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";
import { ADMIN_ROLES_NAMESPACES } from "./route";

export interface AdminRolePromotionsRouteData {
  adminUserId: AdminIdentity;
}

/** The Roles page's messages, plus the content names of each plugin a condition can count. */
export const promotionNamespaces = ({
  contentTypes,
}: Pick<AdminPromotionCriteria, "contentTypes">): string[] =>
  [
    ...ADMIN_ROLES_NAMESPACES,
    ...new Set(contentTypes.map(({ pluginId }) => `${pluginId}.content`)),
  ].slice(0, MAX_NAMESPACES);

/** The Promotions tab: warms the rules, the condition types and their messages. */
export const loadAdminRolePromotionsRoute = async ({
  adminAccess,
  locale,
  queryClient,
}: AdminScreenContext & {
  locale: string;
}): Promise<AdminRolePromotionsRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_ROLE_PERMISSIONS.promotions);
  const adminUserId = adminIdentityOf(adminAccess);
  const [, criteria] = await Promise.all([
    queryClient.query({
      ...adminPromotionRulesQuery(adminUserId),
      staleTime: "static",
    }),
    queryClient.query({
      ...adminPromotionCriteriaQuery(adminUserId),
      staleTime: "static",
    }),
  ]);

  await queryClient.query({
    ...intlQueryOptions({ locale, namespaces: promotionNamespaces(criteria) }),
    staleTime: "static",
  });

  return { adminUserId };
};
