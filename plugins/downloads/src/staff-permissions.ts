import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";
/** Authorizes publication of private packages and manual license grants. */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: { resources: ["can_manage"] },
});
