import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  ANALYTICS_REPORTS,
  zodAnalyticsExportQuery,
} from "@/lib/analytics/contract";
import { analyticsCsvFilename } from "@/lib/analytics/csv";
import { readAnalyticsExport } from "@/lib/analytics/export";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  openAnalyticsReport,
  PRIVATE_NO_STORE,
  REPORT_ERROR_RESPONSES,
  STALE_RESPONSE,
} from "../lib/request";

export const analyticsExportAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.analytics.canExport,
  route: {
    method: "get",
    path: "/{report}/export",
    description:
      "Download a report as CSV with every row the admin may see, from the same queries and cutoff as the report. Send its `cutoff` and `revision` to be told when the numbers changed since; for today, whose numbers never stand still, only a change of access, filters or coverage counts. The moderation report also needs can_view_moderation",
    request: {
      params: z.object({ report: z.enum(ANALYTICS_REPORTS) }),
      query: zodAnalyticsExportQuery,
    },
    responses: {
      200: {
        content: { "text/csv": { schema: z.string() } },
        description: "CSV file",
      },
      ...REPORT_ERROR_RESPONSES,
      ...STALE_RESPONSE,
    },
  },
  handler: async c => {
    const { revision, ...query } = c.req.valid("query");
    const opened = await openAnalyticsReport(
      c,
      c.req.valid("param").report,
      query,
      access => access.canExport,
    );
    if ("issue" in opened) {
      return c.json({ code: opened.issue }, 400, PRIVATE_NO_STORE);
    }
    const exported =
      "context" in opened && (await readAnalyticsExport(opened.context));
    // Also what a client that left while waiting is told: it no longer listens.
    if (!exported || (revision && exported.report.revision !== revision)) {
      return c.json({ code: "stale" as const }, 409, PRIVATE_NO_STORE);
    }

    const { lines, report, stream } = exported;
    // A copy of the numbers leaves the system: say which, never the numbers.
    await writeAuditLog(c, {
      action: "analytics.exported",
      metadata: {
        end: report.range.end,
        filters: report.filters,
        report: report.report,
        rows: lines,
        start: report.range.start,
      },
      target: {
        id: report.report,
        label: report.report,
        type: "analytics_report",
      },
    });

    return c.body(stream(), 200, {
      ...PRIVATE_NO_STORE,
      "Content-Disposition": `attachment; filename="${analyticsCsvFilename(report)}"`,
      "Content-Type": "text/csv; charset=utf-8",
    });
  },
});
