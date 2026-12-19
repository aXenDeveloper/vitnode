import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { forumRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

/** The forum's own staff permissions; the Content Engine adds those of its content types. */
export const staffPermissions = defineStaffPermissions(manifest, {
  moderator: {
    widgets: ["can_edit"],
    // Choose, replace or clear the best answer of any topic in the forums the
    // grant covers - closed topics included.
    solutions: [{ permission: "can_manage_solutions", scope: forumRef.id }],
  },
});
