import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  ANALYTICS_REPORTS,
  zodAnalyticsBreakdown,
  zodAnalyticsBreakdownQuery,
} from "@/lib/analytics/contract";
import { buildAnalyticsBreakdown } from "@/lib/analytics/reports";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/openapi";

import {
  openAnalyticsReport,
  PRIVATE_NO_STORE,
  REPORT_ERROR_RESPONSES,
  STALE_RESPONSE,
} from "../lib/request";

export const analyticsBreakdownAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.analytics.canView,
  route: {
    method: "get",
    path: "/{report}/breakdown",
    description:
      "One page of a report's ranked table (items, or forum sections), read at the report's cutoff",
    request: {
      params: z.object({ report: z.enum(ANALYTICS_REPORTS) }),
      query: zodAnalyticsBreakdownQuery,
    },
    responses: {
      200: json(zodAnalyticsBreakdown, "The page"),
      ...REPORT_ERROR_RESPONSES,
      404: { description: "The report has no ranked table" },
      ...STALE_RESPONSE,
    },
  },
  handler: async c => {
    const { page, ...query } = c.req.valid("query");
    const opened = await openAnalyticsReport(
      c,
      c.req.valid("param").report,
      query,
    );
    if ("stale" in opened) {
      return c.json({ code: "stale" as const }, 409, PRIVATE_NO_STORE);
    }
    if ("issue" in opened) {
      return c.json({ code: opened.issue }, 400, PRIVATE_NO_STORE);
    }
    const breakdown = await buildAnalyticsBreakdown(opened.context, page);
    if (!breakdown) return c.body(null, 404, PRIVATE_NO_STORE);

    return c.json(breakdown, 200, PRIVATE_NO_STORE);
  },
});
