import type { PluginRoutePageProps } from "@/routing";
import type { AdminCookiesRouteData } from "@/tanstack/admin/cookies/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminCookiesRoute } from "@/tanstack/admin/cookies/route";
import { AdminCookiesRouteContent } from "@/tanstack/admin/cookies/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminCookiesPage = ({
  loaderData,
}: PluginRoutePageProps<AdminCookiesRouteData>) => (
  <AdminCookiesRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminCookiesRouteData>({
  load: async ({ context, t }) =>
    await loadAdminCookiesRoute({ ...context, t }),
  head: ({ loaderData }) => ({
    description: loaderData?.description,
    title: loaderData?.title,
  }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "system", "cookies"] }),
});

export default AdminCookiesPage;
