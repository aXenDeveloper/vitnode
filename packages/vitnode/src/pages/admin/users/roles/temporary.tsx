import type { PluginRoutePageProps } from "@/routing";
import type { RoleGrantsRouteSearch } from "@/tanstack/admin/roles/grants-route-search";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRoleGrantsParams } from "@/views/admin/views/core/users/role-grants/role-grants-api";

import { roleGrantsRouteParams } from "@/tanstack/admin/roles/grants-route-search";
import { loadAdminRoleGrantsRoute } from "@/tanstack/admin/roles/route";
import { AdminRoleGrantsRouteContent } from "@/tanstack/admin/roles/temporary-screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

interface AdminRoleGrantsRouteData {
  adminUserId: AdminIdentity;
  params: AdminRoleGrantsParams;
}

const AdminRoleGrantsPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminRoleGrantsRouteData, RoleGrantsRouteSearch>) => (
  <AdminRoleGrantsRouteContent
    {...loaderData}
    navigate={navigate}
    search={search}
  />
);

export const route = defineAdminRoute<
  AdminRoleGrantsRouteData,
  RoleGrantsRouteSearch
>({
  load: async ({ context, search }) =>
    await loadAdminRoleGrantsRoute({
      ...context,
      params: roleGrantsRouteParams(search),
    }),
});

export default AdminRoleGrantsPage;
