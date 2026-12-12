import type { PluginRoutePageProps } from "@/routing";
import type { AdminBansRouteData } from "@/tanstack/admin/bans/route";
import type { AdminBansRouteSearch } from "@/tanstack/admin/bans/route-search";

import { loadAdminBansRoute } from "@/tanstack/admin/bans/route";
import { adminBansRouteParams } from "@/tanstack/admin/bans/route-search";
import { AdminBansRouteContent } from "@/tanstack/admin/bans/screen";
import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminBansPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminBansRouteData, AdminBansRouteSearch>) => (
  <AdminBansRouteContent {...loaderData} navigate={navigate} search={search} />
);

export const route = defineAdminRoute<AdminBansRouteData, AdminBansRouteSearch>(
  {
    // `head` after `load`, always.
    load: async ({ context, search, t }) =>
      await loadAdminBansRoute({
        ...context,
        params: adminBansRouteParams(search),
        t,
      }),
    head: ({ loaderData }) => ({ ...loaderData }),

    breadcrumb: adminBreadcrumb({ segments: ["core", "users", "bans"] }),
  },
);

export default AdminBansPage;
