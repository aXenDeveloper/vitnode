import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";

export const ADMIN_ANALYTICS_PERMISSIONS = {
  view: coreStaffPermissions.admin.analytics.canView,
} as const;
