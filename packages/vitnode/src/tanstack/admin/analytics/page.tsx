import type { AnalyticsReportId } from "@vitnode/api/lib/analytics/contract";

import type { PluginRoutePageProps } from "@/routing";

import type { AdminAnalyticsRouteData } from "./route";
import type { AnalyticsSearch } from "./route-search";

import { defineAdminRoute } from "../../plugin-routes";
import { adminBreadcrumb } from "../breadcrumb";
import { loadAnalyticsReport } from "./route";
import { AdminAnalyticsRouteContent } from "./screen";

/** Every report is the same page around different panels. */
export const AdminAnalyticsPage = ({
  loaderData,
  navigate,
}: PluginRoutePageProps<AdminAnalyticsRouteData, AnalyticsSearch>) => (
  <AdminAnalyticsRouteContent {...loaderData} navigate={navigate} />
);

export const defineAnalyticsRoute = (report: AnalyticsReportId) =>
  defineAdminRoute<AdminAnalyticsRouteData, AnalyticsSearch>({
    load: async ({ context, search, t }) =>
      await loadAnalyticsReport({ ...context, report, search, t }),
    head: ({ loaderData }) => ({ ...loaderData }),

    breadcrumb: adminBreadcrumb({ segments: ["core", "analytics", report] }),
  });
