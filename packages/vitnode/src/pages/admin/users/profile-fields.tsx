import type { PluginRoutePageProps } from "@/routing";
import type { AdminProfileFieldsRouteData } from "@/tanstack/admin/profile-fields/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminProfileFieldsRoute } from "@/tanstack/admin/profile-fields/route";
import { AdminProfileFieldsRouteContent } from "@/tanstack/admin/profile-fields/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminProfileFieldsPage = ({
  loaderData,
}: PluginRoutePageProps<AdminProfileFieldsRouteData>) => (
  <AdminProfileFieldsRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminProfileFieldsRouteData>({
  load: async ({ context, t }) =>
    await loadAdminProfileFieldsRoute({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({
    segments: ["core", "users", "profile-fields"],
  }),
});

export default AdminProfileFieldsPage;
