import { defineRoleSettings } from "@vitnode/api/lib/role-settings";
import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";

/** Switch on creation for eligible roles. Staff access is a separate moderator grant. */
export const roleSettings = defineRoleSettings(manifest, {
  tickets: {
    create: { type: "boolean", default: false, guests: false },
    billing: { type: "boolean", default: false, guests: false },
  },
});

export const staffPermissions = defineStaffPermissions(manifest, {
  moderator: { tickets: ["can_handle"] },
});
