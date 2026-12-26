import { buildRoute } from "@/builders";
import {
  analyticsReportsOf,
  loadAnalyticsAccess,
} from "@/lib/analytics/access";
import {
  ANALYTICS_VERSION,
  zodAnalyticsCapabilities,
  zodAnalyticsCapabilitiesQuery,
} from "@/lib/analytics/contract";
import { analyticsDayOf } from "@/lib/analytics/range";
import { loadAnalyticsStatus } from "@/lib/analytics/refresh";
import { analyticsSectionKey } from "@/lib/analytics/sources";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/openapi";

import { PRIVATE_NO_STORE } from "../lib/request";

export const analyticsCapabilitiesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.analytics.canView,
  route: {
    method: "get",
    path: "/capabilities",
    description:
      "The Advanced Analytics reports, content types and sections the admin may see, and whether they may export",
    request: { query: zodAnalyticsCapabilitiesQuery },
    responses: {
      200: json(zodAnalyticsCapabilities, "What the admin may open"),
    },
  },
  handler: async c => {
    const [access, status] = await Promise.all([
      loadAnalyticsAccess(c),
      loadAnalyticsStatus(c.get("db")),
    ]);

    return c.json(
      {
        canExport: access.canExport,
        reports: analyticsReportsOf(access),
        pluginReports: access.reports.map(({ info }) => info),
        sources: access.sources.map(
          ({ contentTypeId, key, kind, pluginId, read, registered }) => ({
            contentTypeId,
            key,
            kind,
            pluginId,
            sections: read.sections.map(({ id, label }) => ({
              key: analyticsSectionKey(registered, id),
              label,
            })),
          }),
        ),
        status,
        today: analyticsDayOf(new Date()),
        version: ANALYTICS_VERSION,
      },
      200,
      PRIVATE_NO_STORE,
    );
  },
});
