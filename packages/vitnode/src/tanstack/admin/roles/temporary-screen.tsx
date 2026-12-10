import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRoleGrantsParams } from "@/views/admin/views/core/users/role-grants/role-grants-api";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { searchAdminUsersInBrowser } from "@/views/admin/views/core/users/list/users-query";
import {
  adminRoleGrantsQuery,
  adminRoleGrantsQueryRoot,
  createAdminRoleGrant,
  endAdminRoleGrant,
  extendAdminRoleGrant,
} from "@/views/admin/views/core/users/role-grants/role-grants-api";
import { RoleGrantsContent } from "@/views/admin/views/core/users/role-grants/role-grants-content";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminTableNavigate } from "../table-search";
import type {
  RoleGrantsRouteSearch,
  UncheckedRoleGrantsSearch,
} from "./grants-route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { invalidateAdminUsers } from "../users/query";
import {
  roleGrantsSearchFrom,
  roleGrantsSearchParams,
} from "./grants-route-search";
import { ADMIN_ROLES_NAMESPACES } from "./route";

/** Refreshes every view a role change shows up in. */
export const useRefreshAfterRoleGrantChange = () => {
  const queryClient = useQueryClient();

  return React.useCallback(
    async (adminUserId: AdminIdentity) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: adminRoleGrantsQueryRoot(adminUserId),
        }),
        invalidateAdminUsers(queryClient, adminUserId),
      ]);
    },
    [queryClient],
  );
};

export interface AdminRoleGrantsRouteProps {
  adminUserId: AdminIdentity;
  navigate: AdminTableNavigate<RoleGrantsRouteSearch>;
  params: AdminRoleGrantsParams;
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
  const refresh = useRefreshAfterRoleGrantChange();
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
        data={data}
        onCreate={async values => {
          const result = await createAdminRoleGrant(values);
          if (!isAdminMutationError(result)) await refresh(adminUserId);

          return result;
        }}
        onEnd={async (id, keep) => {
          const result = await endAdminRoleGrant(id, keep);
          if (!isAdminMutationError(result)) await refresh(adminUserId);

          return result;
        }}
        onExtend={async (id, days) => {
          const result = await extendAdminRoleGrant(id, days);
          if (!isAdminMutationError(result)) await refresh(adminUserId);

          return result;
        }}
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
