import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "@/manifest.gen";

/** Administrators allowed to issue, review and revoke links. */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: { invitations: ["can_manage"] },
});
