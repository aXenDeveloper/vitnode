import type { PluginRoutePageProps } from "@/routing";
import type { AdminRoleStoreRouteData } from "@/tanstack/admin/roles/store-route";
import type { RoleStoreRouteSearch } from "@/tanstack/admin/roles/store-route-search";

import { loadAdminRoleStoreRoute } from "@/tanstack/admin/roles/store-route";
import { roleStoreRouteParams } from "@/tanstack/admin/roles/store-route-search";
import { AdminRoleStoreRouteContent } from "@/tanstack/admin/roles/store-screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminRoleStorePage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminRoleStoreRouteData, RoleStoreRouteSearch>) => (
  <AdminRoleStoreRouteContent
    {...loaderData}
    navigate={navigate}
    search={search}
  />
);

export const route = defineAdminRoute<
  AdminRoleStoreRouteData,
  RoleStoreRouteSearch
>({
  load: async ({ context, search }) =>
    await loadAdminRoleStoreRoute({
      ...context,
      params: roleStoreRouteParams(search),
    }),
});

export default AdminRoleStorePage;
