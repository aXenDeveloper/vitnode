import type { PluginRoutePageProps } from "@/routing";
import type { AdminLegalRouteData } from "@/tanstack/admin/legal/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminLegalLayout } from "@/tanstack/admin/legal/route";
import { AdminLegalLayoutContent } from "@/tanstack/admin/legal/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminLegalLayout = ({
  children,
  loaderData,
}: PluginRoutePageProps<AdminLegalRouteData> & {
  children: React.ReactNode;
}) => (
  <AdminLegalLayoutContent {...loaderData}>{children}</AdminLegalLayoutContent>
);

export const route = defineAdminRoute<AdminLegalRouteData>({
  load: async ({ context, t }) => await loadAdminLegalLayout({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "system", "legal"] }),
});

export default AdminLegalLayout;
