import type { PluginRoutePageProps } from "@/routing";
import type { AdminWebhookRouteData } from "@/tanstack/admin/webhooks/detail-route";

import { AdminWebhookBreadcrumbContent } from "@/tanstack/admin/webhooks/detail-breadcrumb";
import { loadAdminWebhookRoute } from "@/tanstack/admin/webhooks/detail-route";
import { AdminWebhookRouteContent } from "@/tanstack/admin/webhooks/detail-screen";
import {
  defineAdminRoute,
  routeBreadcrumbGroup,
} from "@/tanstack/plugin-routes";

const AdminWebhookPage = ({
  loaderData,
}: PluginRoutePageProps<AdminWebhookRouteData>) => (
  <AdminWebhookRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminWebhookRouteData>({
  // `head` after `load`, always.
  load: async ({ context, params, t }) =>
    await loadAdminWebhookRoute({ ...context, id: params.id, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: routeBreadcrumbGroup(function AdminWebhookBreadcrumb({ params }) {
    return <AdminWebhookBreadcrumbContent params={params} />;
  }),
});

export default AdminWebhookPage;
