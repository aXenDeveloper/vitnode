import type { PluginRoutePageProps } from "@/routing";
import type { AdminBulkMailListRouteData } from "@/tanstack/admin/bulk-mail/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminBulkMailListRoute } from "@/tanstack/admin/bulk-mail/route";
import { AdminBulkMailListRouteContent } from "@/tanstack/admin/bulk-mail/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminBulkMailListPage = ({
  loaderData,
}: PluginRoutePageProps<AdminBulkMailListRouteData>) => (
  <AdminBulkMailListRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminBulkMailListRouteData>({
  load: async ({ context, t }) =>
    await loadAdminBulkMailListRoute({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "users", "bulk-mail"] }),
});

export default AdminBulkMailListPage;
