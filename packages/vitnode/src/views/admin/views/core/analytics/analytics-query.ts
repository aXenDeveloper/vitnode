import type {
  AnalyticsReport,
  AnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AnalyticsSearch } from "@/tanstack/admin/analytics/route-search";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { saveBlob } from "@/lib/save-blob";
import { fetcher } from "@/tanstack/fetcher";
import {
  AdminRequestError,
  describeAdminParams,
} from "@/views/admin/admin-request";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import { adminScopedQueryKey } from "@/views/admin/views/core/shared/admin-scope";

export const ADMIN_ANALYTICS_SCREEN = "analytics";

interface AnalyticsScope {
  adminUserId: AdminIdentity;
  /** Section names and titles come back in this language. */
  locale: string;
}

interface AnalyticsReportScope extends AnalyticsScope {
  report: AnalyticsReportId;
  search: AnalyticsSearch;
}

/** What decides a report's numbers. Sorting and paging one of its tables does not. */
const reportQueryOf = ({ locale, search }: AnalyticsReportScope) => ({
  compare: search.compare ?? ("previous" as const),
  grain: search.grain ?? ("auto" as const),
  locale,
  order: "desc" as const,
  ...(search.range ? { range: search.range } : {}),
  ...(search.from && search.to ? { from: search.from, to: search.to } : {}),
  ...(search.type ? { type: search.type } : {}),
  ...(search.section ? { section: search.section } : {}),
});

const tableQueryOf = ({ search }: AnalyticsReportScope) => ({
  ...(search.sort ? { sort: search.sort } : {}),
  ...(search.order ? { order: search.order } : {}),
});

const MODULE = {
  method: "get",
  module: "admin/analytics",
  plugin: manifest.id,
} as const;

export const analyticsCapabilitiesQueryOptions = ({
  adminUserId,
  locale,
}: AnalyticsScope) =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await readAdminJson(
        await fetcher({
          ...MODULE,
          args: { query: { locale } },
          options: { signal },
          path: "/capabilities",
        }),
        "the analytics capabilities",
      ),
    queryKey: adminScopedQueryKey(
      ADMIN_ANALYTICS_SCREEN,
      adminUserId,
      "capabilities",
      locale,
    ),
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const analyticsReportQueryKey = (
  adminUserId: AdminIdentity,
  report: AnalyticsReportId,
) => adminScopedQueryKey(ADMIN_ANALYTICS_SCREEN, adminUserId, "report", report);

export const analyticsReportQueryOptions = (scope: AnalyticsReportScope) => {
  const query = reportQueryOf(scope);

  return queryOptions({
    queryFn: async ({ signal }) =>
      await readAdminJson(
        await fetcher({
          ...MODULE,
          args: { params: { report: scope.report }, query },
          options: { signal },
          path: "/{report}",
        }),
        `the ${scope.report} analytics`,
        describeAdminParams(query),
      ),
    queryKey: [
      ...analyticsReportQueryKey(scope.adminUserId, scope.report),
      query,
    ],
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });
};

/**
 * Another page or order of the report's ranked table, read at the report's
 * `cutoff` so the rows add up to the numbers above them.
 */
export const analyticsBreakdownQueryOptions = ({
  cutoff,
  ...scope
}: AnalyticsReportScope & { cutoff: string }) => {
  const query = {
    ...reportQueryOf(scope),
    ...tableQueryOf(scope),
    cutoff,
    page: scope.search.page ?? 1,
  };

  return queryOptions({
    queryFn: async ({ signal }) =>
      await readAdminJson(
        await fetcher({
          ...MODULE,
          args: { params: { report: scope.report }, query },
          options: { signal },
          path: "/{report}/breakdown",
        }),
        `the ${scope.report} analytics table`,
        describeAdminParams(query),
      ),
    queryKey: adminScopedQueryKey(
      ADMIN_ANALYTICS_SCREEN,
      scope.adminUserId,
      "breakdown",
      scope.report,
      query,
    ),
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });
};

/** `vitnode-analytics-forum-2026-10-01_2026-10-30`, never a private label. */
export const analyticsFileName = ({
  chart,
  range,
  report,
}: {
  chart?: string;
  range: { end: string; start: string };
  report: AnalyticsReportId;
}): string =>
  ["vitnode-analytics", report, chart, `${range.start}_${range.end}`]
    .filter(Boolean)
    .join("-")
    .replaceAll("first_reply", "first-reply")
    .replaceAll("report_age", "report-age");

/**
 * Saves the report as CSV, in the order the table shows. The API checks
 * `can_export` and answers 409 when the numbers differ from the report on
 * screen. Browser-only.
 *
 * @throws {AdminRequestError} With the API's status when it refuses.
 */
export const downloadAnalyticsReport = async ({
  data,
  ...scope
}: Omit<AnalyticsReportScope, "adminUserId"> & {
  data: AnalyticsReport;
}): Promise<void> => {
  const query = {
    ...reportQueryOf({ ...scope, adminUserId: null }),
    ...tableQueryOf({ ...scope, adminUserId: null }),
    cutoff: data.cutoff,
    revision: data.revision,
  };
  const response = await fetcherClient({
    ...MODULE,
    args: { params: { report: scope.report }, query },
    options: { credentials: "include" },
    path: "/{report}/export",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the analytics export");
  }

  saveBlob(
    await response.blob(),
    `${analyticsFileName({ range: data.range, report: scope.report })}.csv`,
    "attached",
  );
};
