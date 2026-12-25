import type { PluginRoutePageProps } from "@/routing";
import type { AnalyticsSearch } from "@/tanstack/admin/analytics/route-search";

import { loadAnalyticsLanding } from "@/tanstack/admin/analytics/route";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminAnalyticsIndex = (
  _props: PluginRoutePageProps<undefined, AnalyticsSearch>,
) => null;

export const route = defineAdminRoute<undefined, AnalyticsSearch>({
  load: async ({ context, search, t }) =>
    await loadAnalyticsLanding({ ...context, search, t }),

  breadcrumb: null,
});

export default AdminAnalyticsIndex;
