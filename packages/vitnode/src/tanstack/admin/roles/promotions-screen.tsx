import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { searchAdminUsersInBrowser } from "@/views/admin/views/core/users/list/users-query";
import { adminRoleGrantsQueryRoot } from "@/views/admin/views/core/users/role-grants/role-grants-api";
import {
  adminPromotionCriteriaQuery,
  adminPromotionRulesQuery,
  adminPromotionsQueryRoot,
  deleteAdminPromotionRule,
  reorderAdminPromotionRules,
  runAdminPromotionRule,
  saveAdminPromotionRule,
} from "@/views/admin/views/core/users/role-promotions/role-promotions-api";
import { RolePromotionsContent } from "@/views/admin/views/core/users/role-promotions/role-promotions-content";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminRolePromotionsRouteData } from "./promotions-route";

import { RouteMessages } from "../../i18n/route-messages";
import { invalidateAdminUsers } from "../users/query";
import { promotionNamespaces } from "./promotions-route";

const RolePromotionsScreen = ({
  adminUserId,
}: AdminRolePromotionsRouteData) => {
  const t = useTranslations("admin.role_automation.promotions");
  const queryClient = useQueryClient();
  const {
    data: { roles, rules },
  } = useSuspenseQuery(adminPromotionRulesQuery(adminUserId));
  const { data: criteria } = useSuspenseQuery(
    adminPromotionCriteriaQuery(adminUserId),
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: adminPromotionsQueryRoot(adminUserId),
    });
  };

  return (
    <RolePromotionsContent
      adminUserId={adminUserId}
      criteria={criteria}
      onDelete={async id => {
        const result = await deleteAdminPromotionRule(id);
        if (!isAdminMutationError(result)) await refresh();

        return result;
      }}
      onReorder={async ids => {
        const result = await reorderAdminPromotionRules(ids);
        if (isAdminMutationError(result)) {
          throw new Error(`Saving the order answered ${result.error.status}.`);
        }
        await refresh();
        toast.success(t("reorder.success"), {
          description: t("reorder.success_desc"),
        });
      }}
      onRun={async id => {
        const result = await runAdminPromotionRule(id);
        if (!isAdminMutationError(result)) {
          // A run changes members' roles and may create temporary grants.
          await Promise.all([
            refresh(),
            invalidateAdminUsers(queryClient, adminUserId),
            queryClient.invalidateQueries({
              queryKey: adminRoleGrantsQueryRoot(adminUserId),
            }),
          ]);
        }

        return result;
      }}
      onSave={async args => {
        const result = await saveAdminPromotionRule(args);
        if (!isAdminMutationError(result)) await refresh();

        return result;
      }}
      roles={roles}
      rules={rules}
      searchRoles={searchAdminRolesInBrowser}
      searchUsers={searchAdminUsersInBrowser}
    />
  );
};

export const AdminRolePromotionsRouteContent = (
  props: AdminRolePromotionsRouteData,
) => {
  const { data: criteria } = useSuspenseQuery(
    adminPromotionCriteriaQuery(props.adminUserId),
  );

  return (
    <RouteMessages namespaces={promotionNamespaces(criteria)}>
      <RolePromotionsScreen {...props} />
    </RouteMessages>
  );
};
