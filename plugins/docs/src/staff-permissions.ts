import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "@/manifest.gen";

/** AdminCP access is separate from changing the live page or navigation. */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: {
    pages: [
      "can_view",
      { permission: "can_edit", dependsOn: ["can_view"] },
      { permission: "can_publish", dependsOn: ["can_view"] },
      { permission: "can_delete", dependsOn: ["can_view"] },
      { permission: "can_manage_tree", dependsOn: ["can_view"] },
    ],
  },
});
