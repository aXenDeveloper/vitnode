import { useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { searchAdminUsersInBrowser } from "@/views/admin/views/core/users/list/users-query";
import { adminRoleGrantsQuery } from "@/views/admin/views/core/users/role-grants/role-grants-api";
import { RoleGrantsContent } from "@/views/admin/views/core/users/role-grants/role-grants-content";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminTableNavigate } from "../table-search";
import type {
  RoleGrantsRouteSearch,
  UncheckedRoleGrantsSearch,
} from "./grants-route-search";
import type { AdminRoleGrantsRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import {
  roleGrantsSearchFrom,
  roleGrantsSearchParams,
} from "./grants-route-search";
import { useRoleGrantMutations } from "./role-grant-mutations";
import { ADMIN_ROLES_NAMESPACES } from "./route";

interface AdminRoleGrantsRouteProps extends AdminRoleGrantsRouteData {
  navigate: AdminTableNavigate<RoleGrantsRouteSearch>;
  search: UncheckedRoleGrantsSearch;
}

const RoleGrantsScreen = ({
  adminUserId,
  navigate,
  params,
  search,
}: AdminRoleGrantsRouteProps) => {
  const { data } = useSuspenseQuery(
    adminRoleGrantsQuery({ adminUserId, params }),
  );
  const mutations = useRoleGrantMutations(adminUserId);
  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: roleGrantsSearchFrom(nextSearch),
        });
      },
      searchParams: roleGrantsSearchParams(search),
    }),
    [navigate, search],
  );

  return (
    <DataTableNavigationProvider value={navigation}>
      <RoleGrantsContent
        {...mutations}
        data={data}
        searchRoles={searchAdminRolesInBrowser}
        searchUsers={searchAdminUsersInBrowser}
      />
    </DataTableNavigationProvider>
  );
};

export const AdminRoleGrantsRouteContent = (
  props: AdminRoleGrantsRouteProps,
) => (
  <RouteMessages namespaces={ADMIN_ROLES_NAMESPACES}>
    <RoleGrantsScreen {...props} />
  </RouteMessages>
);
