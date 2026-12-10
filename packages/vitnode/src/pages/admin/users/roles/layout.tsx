import type { PluginRoutePageProps } from "@/routing";
import type { AdminRolesLayoutData } from "@/tanstack/admin/roles/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { AdminRolesLayoutContent } from "@/tanstack/admin/roles/layout";
import { loadAdminRolesLayout } from "@/tanstack/admin/roles/route";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminRolesLayout = ({
  children,
  loaderData,
}: PluginRoutePageProps<AdminRolesLayoutData> & {
  children: React.ReactNode;
}) => (
  <AdminRolesLayoutContent {...loaderData}>{children}</AdminRolesLayoutContent>
);

export const route = defineAdminRoute<AdminRolesLayoutData>({
  // `head` after `load`, always.
  load: async ({ context, t }) => await loadAdminRolesLayout({ ...context, t }),
  head: ({ loaderData }) => ({
    description: loaderData?.description,
    title: loaderData?.title,
  }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "users", "roles"] }),
});

export default AdminRolesLayout;
