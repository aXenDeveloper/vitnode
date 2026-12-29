import type { PluginRoutePageProps } from "@/routing";
import type { AdminLegalEditorRouteData } from "@/tanstack/admin/legal/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminLegalEditorRoute } from "@/tanstack/admin/legal/route";
import { AdminLegalEditorRouteContent } from "@/tanstack/admin/legal/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminLegalEditorPage = ({
  loaderData,
}: PluginRoutePageProps<AdminLegalEditorRouteData>) => (
  <AdminLegalEditorRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminLegalEditorRouteData>({
  load: async ({ context, params, t }) =>
    await loadAdminLegalEditorRoute({ ...context, kind: params.kind, t }),
  head: ({ loaderData }) => ({
    description: loaderData?.description,
    title: loaderData?.title,
  }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "system", "legal"] }),
});

export default AdminLegalEditorPage;
