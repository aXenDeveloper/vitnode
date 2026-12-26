import type { z } from "@hono/zod-openapi";
import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { AnalyticsAccess } from "@/lib/analytics/access";
import type {
  AnalyticsQueryIssue,
  AnalyticsReportId,
  zodAnalyticsExportQuery,
} from "@/lib/analytics/contract";
import type { AnalyticsReportContext } from "@/lib/analytics/reports/context";

import {
  analyticsReportsOf,
  loadAnalyticsAccess,
} from "@/lib/analytics/access";
import {
  zodAnalyticsQueryError,
  zodAnalyticsStale,
} from "@/lib/analytics/contract";
import { loadAnalyticsReportContext } from "@/lib/analytics/reports";
import {
  isUsableCutoff,
  planAnalyticsReport,
} from "@/lib/analytics/reports/plan";
import { json } from "@/modules/openapi";

/** Reports depend on who asks, so nothing between here and the admin keeps one. */
export const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

export const REPORT_ERROR_RESPONSES = {
  400: json(
    zodAnalyticsQueryError,
    "The dates, filters or sorting cannot be used for this report",
  ),
  403: { description: "The admin may not open this report" },
};

export const STALE_RESPONSE = {
  409: json(
    zodAnalyticsStale,
    "The numbers changed since the report was read, or it is over a day old",
  ),
};

type ReportQuery = Omit<z.output<typeof zodAnalyticsExportQuery>, "revision">;

/**
 * Checks the admin's access and the query, in that order, so an admin who may
 * not open a report learns nothing from its validation.
 *
 * @throws HTTPException 403 when the report is not theirs to open.
 */
export const openAnalyticsReport = async (
  c: Context,
  report: AnalyticsReportId,
  { cutoff, ...query }: ReportQuery,
  allowed: (access: AnalyticsAccess) => boolean = () => true,
): Promise<
  | { context: AnalyticsReportContext }
  | { issue: AnalyticsQueryIssue }
  | { stale: true }
> => {
  const access = await loadAnalyticsAccess(c);
  if (!allowed(access) || !analyticsReportsOf(access).includes(report)) {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  const now = new Date();
  const instant = cutoff ? new Date(cutoff) : now;
  if (!isUsableCutoff(instant, now)) return { stale: true };
  const planned = planAnalyticsReport(
    report,
    query,
    instant,
    access.reports.find(({ info }) => info.id === report)?.info,
  );
  if ("issue" in planned) return planned;

  const context = await loadAnalyticsReportContext(c, access, planned.plan);

  return context ? { context } : { issue: "invalid_filter" };
};
