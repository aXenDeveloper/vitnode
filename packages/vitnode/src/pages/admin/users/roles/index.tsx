import type { PluginRoutePageProps } from "@/routing";
import type { AdminRolesRouteData } from "@/tanstack/admin/roles/route";
import type { RolesRouteSearch } from "@/tanstack/admin/roles/route-search";

import { loadAdminRolesRoute } from "@/tanstack/admin/roles/route";
import { rolesRouteParams } from "@/tanstack/admin/roles/route-search";
import { AdminRolesRouteContent } from "@/tanstack/admin/roles/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminRolesPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminRolesRouteData, RolesRouteSearch>) => (
  <AdminRolesRouteContent {...loaderData} navigate={navigate} search={search} />
);

export const route = defineAdminRoute<AdminRolesRouteData, RolesRouteSearch>({
  // `head` after `load`, always.
  load: async ({ context, search }) =>
    await loadAdminRolesRoute({
      ...context,
      params: rolesRouteParams(search),
    }),
  head: ({ t }) => ({
    description: t("admin.role_automation.tab_descriptions.roles"),
    title: t("admin.role_automation.tabs.roles"),
  }),
});

export default AdminRolesPage;
