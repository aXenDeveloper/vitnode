import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  ANALYTICS_REPORTS,
  zodAnalyticsQuery,
  zodAnalyticsReport,
} from "@/lib/analytics/contract";
import { buildAnalyticsReport } from "@/lib/analytics/reports";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/openapi";

import {
  openAnalyticsReport,
  PRIVATE_NO_STORE,
  REPORT_ERROR_RESPONSES,
  STALE_RESPONSE,
} from "../lib/request";

export const analyticsReportAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.analytics.canView,
  route: {
    method: "get",
    path: "/{report}",
    description:
      "One Advanced Analytics report: headline numbers, charts and tables read at one instant, limited to the content the admin may see. The moderation report also needs can_view_moderation",
    request: {
      params: z.object({ report: z.enum(ANALYTICS_REPORTS) }),
      query: zodAnalyticsQuery,
    },
    responses: {
      200: json(zodAnalyticsReport, "The report"),
      ...REPORT_ERROR_RESPONSES,
      ...STALE_RESPONSE,
    },
  },
  handler: async c => {
    const opened = await openAnalyticsReport(
      c,
      c.req.valid("param").report,
      c.req.valid("query"),
    );
    if ("stale" in opened) {
      return c.json({ code: "stale" as const }, 409, PRIVATE_NO_STORE);
    }
    if ("issue" in opened) {
      return c.json({ code: opened.issue }, 400, PRIVATE_NO_STORE);
    }

    return c.json(
      await buildAnalyticsReport(opened.context),
      200,
      PRIVATE_NO_STORE,
    );
  },
});
