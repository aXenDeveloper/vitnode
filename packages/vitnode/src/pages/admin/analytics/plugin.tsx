import type { AdminAnalyticsRouteData } from "@/tanstack/admin/analytics/route";
import type { AnalyticsSearch } from "@/tanstack/admin/analytics/route-search";

import { AdminAnalyticsPage } from "@/tanstack/admin/analytics/page";
import { loadAnalyticsReport } from "@/tanstack/admin/analytics/route";
import { AdminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import {
  defineAdminRoute,
  routeBreadcrumbGroup,
} from "@/tanstack/plugin-routes";

export const route = defineAdminRoute<AdminAnalyticsRouteData, AnalyticsSearch>(
  {
    load: async ({ context, params, search, t }) =>
      await loadAnalyticsReport({
        ...context,
        report: params.report,
        search,
        t,
      }),
    head: ({ loaderData }) => ({ ...loaderData }),
    breadcrumb: routeBreadcrumbGroup(function ReportBreadcrumb({ params }) {
      return (
        <AdminBreadcrumb segments={["core", "analytics", params.report]} />
      );
    }),
  },
);
export default AdminAnalyticsPage;
