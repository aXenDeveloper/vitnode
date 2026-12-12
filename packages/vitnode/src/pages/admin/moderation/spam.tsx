import type { PluginRoutePageProps } from "@/routing";
import type { AdminSpamRouteData } from "@/tanstack/admin/spam/route";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminSpamRoute } from "@/tanstack/admin/spam/route";
import { AdminSpamRouteContent } from "@/tanstack/admin/spam/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminSpamPage = ({
  loaderData,
}: PluginRoutePageProps<AdminSpamRouteData>) => (
  <AdminSpamRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminSpamRouteData>({
  load: async ({ context, t }) => await loadAdminSpamRoute({ ...context, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({
    segments: ["core", "moderation", "spam"],
  }),
});

export default AdminSpamPage;
