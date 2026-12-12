import type { PluginRoutePageProps } from "@/routing";
import type { AdminBulkMailEditorRouteData } from "@/tanstack/admin/bulk-mail/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminBulkMailEditorRoute } from "@/tanstack/admin/bulk-mail/route";
import { AdminBulkMailEditorRouteContent } from "@/tanstack/admin/bulk-mail/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminBulkMailCreatePage = ({
  loaderData,
}: PluginRoutePageProps<AdminBulkMailEditorRouteData>) => (
  <AdminBulkMailEditorRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminBulkMailEditorRouteData>({
  load: async ({ context, t }) =>
    await loadAdminBulkMailEditorRoute({ ...context, t }),
  head: ({ loaderData }) => ({ title: loaderData?.title }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "users", "bulk-mail"] }),
});

export default AdminBulkMailCreatePage;
