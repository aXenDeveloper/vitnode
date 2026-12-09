import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "@/manifest.gen";

/** The blog's own staff permissions; the Content Engine adds those of its content types. */
export const staffPermissions = defineStaffPermissions(manifest, {
  moderator: {
    widgets: ["can_edit"],
  },
});
