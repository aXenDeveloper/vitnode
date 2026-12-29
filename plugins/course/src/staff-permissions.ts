import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";
/** Separate editorial access from enrollment, assessment and export capabilities. */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: { courses: ["manage", "all", "enroll", "grade", "reports", "export"] },
});
