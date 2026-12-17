import type { PluginRoutePageProps } from "@/routing";
import type { RoleGrantsRouteSearch } from "@/tanstack/admin/roles/grants-route-search";
import type { AdminRoleGrantsRouteData } from "@/tanstack/admin/roles/route";

import { roleGrantsRouteParams } from "@/tanstack/admin/roles/grants-route-search";
import { loadAdminRoleGrantsRoute } from "@/tanstack/admin/roles/route";
import { AdminRoleGrantsRouteContent } from "@/tanstack/admin/roles/temporary-screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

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
  head: ({ t }) => ({
    description: t("admin.role_automation.tab_descriptions.temporary"),
    title: t("admin.role_automation.tabs.temporary"),
  }),
});

export default AdminRoleGrantsPage;
