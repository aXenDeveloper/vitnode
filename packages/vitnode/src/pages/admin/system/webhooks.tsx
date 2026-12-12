import type { PluginRoutePageProps } from "@/routing";
import type { AdminWebhooksRouteData } from "@/tanstack/admin/webhooks/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminWebhooksRoute } from "@/tanstack/admin/webhooks/route";
import { AdminWebhooksRouteContent } from "@/tanstack/admin/webhooks/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminWebhooksPage = ({
  loaderData,
}: PluginRoutePageProps<AdminWebhooksRouteData>) => (
  <AdminWebhooksRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminWebhooksRouteData>({
  load: async ({ context, t }) =>
    await loadAdminWebhooksRoute({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "system", "webhooks"] }),
});

export default AdminWebhooksPage;
