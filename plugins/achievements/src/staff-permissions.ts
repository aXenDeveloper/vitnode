import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";

export const staffPermissions = defineStaffPermissions(manifest, {
  admin: { badges: ["can_manage"] },
});
