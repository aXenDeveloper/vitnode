import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRolePurchasesParams } from "@/views/admin/views/core/users/role-store/role-store-api";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import {
  adminRolePackagesQuery,
  adminRolePurchasesQuery,
  adminRoleStoreQueryRoot,
  deleteAdminRolePackage,
  saveAdminRolePackage,
} from "@/views/admin/views/core/users/role-store/role-store-api";
import {
  RoleStoreContent,
  RoleStoreDisabledContent,
} from "@/views/admin/views/core/users/role-store/role-store-content";
import { adminRoleStoreStatusQuery } from "@/views/admin/views/core/users/role-store/role-store-status";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminTableNavigate } from "../table-search";
import type {
  RoleStoreRouteSearch,
  UncheckedRoleStoreSearch,
} from "./store-route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_ROLES_NAMESPACES } from "./route";
import {
  roleStoreSearchFrom,
  roleStoreSearchParams,
} from "./store-route-search";

export interface AdminRoleStoreRouteProps {
  adminUserId: AdminIdentity;
  navigate: AdminTableNavigate<RoleStoreRouteSearch>;
  params: AdminRolePurchasesParams;
  search: UncheckedRoleStoreSearch;
}

const RoleStoreScreen = ({
  adminUserId,
  navigate,
  params,
  search,
}: AdminRoleStoreRouteProps) => {
  const queryClient = useQueryClient();
  const { data: packages } = useSuspenseQuery(
    adminRolePackagesQuery(adminUserId),
  );
  const { data: purchases } = useSuspenseQuery(
    adminRolePurchasesQuery({ adminUserId, params }),
  );
  const { data: status } = useSuspenseQuery(
    adminRoleStoreStatusQuery(adminUserId),
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: adminRoleStoreQueryRoot(adminUserId),
    });
  };
  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: roleStoreSearchFrom(nextSearch),
        });
      },
      searchParams: roleStoreSearchParams(search),
    }),
    [navigate, search],
  );

  return (
    <DataTableNavigationProvider value={navigation}>
      <RoleStoreContent
        onDelete={async id => {
          const result = await deleteAdminRolePackage(id);
          if (!isAdminMutationError(result)) await refresh();

          return result;
        }}
        onSave={async args => {
          const result = await saveAdminRolePackage(args);
          if (!isAdminMutationError(result)) await refresh();

          return result;
        }}
        packages={packages}
        providers={status.providers}
        purchases={purchases}
        searchRoles={searchAdminRolesInBrowser}
      />
    </DataTableNavigationProvider>
  );
};

const RoleStoreGate = (props: AdminRoleStoreRouteProps) => {
  const { data: status } = useSuspenseQuery(
    adminRoleStoreStatusQuery(props.adminUserId),
  );

  return status.enabled ? (
    <RoleStoreScreen {...props} />
  ) : (
    <RoleStoreDisabledContent />
  );
};

/** The Store tab; explains how to connect payments while none are configured. */
export const AdminRoleStoreRouteContent = (props: AdminRoleStoreRouteProps) => (
  <RouteMessages namespaces={ADMIN_ROLES_NAMESPACES}>
    <RoleStoreGate {...props} />
  </RouteMessages>
);
