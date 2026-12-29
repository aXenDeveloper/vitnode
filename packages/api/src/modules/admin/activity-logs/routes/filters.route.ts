import { buildRoute } from "@/builders";
import {
  auditFilterOptions,
  zodAuditFilterOptions,
} from "@/lib/audit/registry";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/openapi";

export const activityLogFiltersAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.activity_logs.canView,
  route: {
    method: "get",
    path: "/filters",
    description:
      "The plugins and declared actions the Activity Logs filters offer",
    responses: {
      200: json(zodAuditFilterOptions, "Filter options"),
    },
  },
  handler: c => c.json(auditFilterOptions(c.get("core")), 200),
});
