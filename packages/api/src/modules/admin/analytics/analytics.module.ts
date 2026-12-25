import { buildModule } from "@/builders";

import { analyticsBreakdownAdminRoute } from "./routes/breakdown.route";
import { analyticsCapabilitiesAdminRoute } from "./routes/capabilities.route";
import { analyticsExportAdminRoute } from "./routes/export.route";
import { analyticsReportAdminRoute } from "./routes/report.route";

export const analyticsAdminModule = buildModule({
  name: "analytics",
  // `/capabilities` first: `/{report}` would take it for a report.
  routes: [
    analyticsCapabilitiesAdminRoute,
    analyticsReportAdminRoute,
    analyticsBreakdownAdminRoute,
    analyticsExportAdminRoute,
  ],
});
