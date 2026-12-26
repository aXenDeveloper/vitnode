import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";
export const permissions = defineStaffPermissions(manifest, {
  admin: { workforce: ["can_manage"] },
});
