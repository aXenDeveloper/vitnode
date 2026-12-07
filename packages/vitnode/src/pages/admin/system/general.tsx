import type { PluginRoutePageProps } from "@/routing";
import type { AdminGeneralRouteData } from "@/tanstack/admin/general/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminGeneralRoute } from "@/tanstack/admin/general/route";
import { AdminGeneralRouteContent } from "@/tanstack/admin/general/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminGeneralPage = ({
  loaderData,
}: PluginRoutePageProps<AdminGeneralRouteData>) => (
  <AdminGeneralRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminGeneralRouteData>({
  load: async ({ context, t }) =>
    await loadAdminGeneralRoute({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "system", "general"] }),
});

export default AdminGeneralPage;
