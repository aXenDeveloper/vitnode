import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "@/manifest.gen";

/**
 * Nothing here opens private conversations: there is no staff inbox browser.
 * Reports of private messages show the reported message only (`messages`),
 * and `global` covers the site-wide chat.
 */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: {
    settings: ["can_view", { permission: "can_edit", dependsOn: ["can_view"] }],
    restrictions: [
      "can_view",
      { permission: "can_manage", dependsOn: ["can_view"] },
    ],
  },
  moderator: {
    global: [
      "can_remove",
      "can_silence",
      "can_pin",
      // Reports of global messages: a module declared here gets none by itself.
      "can_view_reports",
      { permission: "can_manage_reports", dependsOn: ["can_view_reports"] },
      { permission: "can_edit_notes", dependsOn: ["can_manage_reports"] },
      { permission: "can_delete_notes", dependsOn: ["can_manage_reports"] },
      "can_warn",
    ],
  },
});
