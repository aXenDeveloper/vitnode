import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";
/** Seller verification is separate from settlement and dispute administration. */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: { marketplace: ["can_manage"], finance: ["can_manage"] },
});
