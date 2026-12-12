import type { PluginRoutePageProps } from "@/routing";
import type { AdminWordFilterRouteData } from "@/tanstack/admin/word-filter/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminWordFilterRoute } from "@/tanstack/admin/word-filter/route";
import { AdminWordFilterRouteContent } from "@/tanstack/admin/word-filter/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminWordFilterPage = ({
  loaderData,
}: PluginRoutePageProps<AdminWordFilterRouteData>) => (
  <AdminWordFilterRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminWordFilterRouteData>({
  load: async ({ context, t }) =>
    await loadAdminWordFilterRoute({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({
    segments: ["core", "moderation", "word-filter"],
  }),
});

export default AdminWordFilterPage;
