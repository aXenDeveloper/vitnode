import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { forumRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

/**
 * The forum's own staff permissions; the Content Engine adds those of its
 * content types. `polls` → `can_manage` lets a moderator close and suppress
 * polls in the forums their grant names - never vote for anyone or see a
 * ballot. Who starts and votes in polls is a role setting (`role-settings.ts`).
 */
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: {
    prefixes: [
      "can_view",
      { permission: "can_create", dependsOn: ["can_view"] },
      { permission: "can_edit", dependsOn: ["can_view"] },
      { permission: "can_merge", dependsOn: ["can_view"] },
      { permission: "can_delete", dependsOn: ["can_view"] },
    ],
  },
  moderator: {
    widgets: ["can_edit"],
    // Choose, replace or clear the best answer of any topic in the forums the
    // grant covers - closed topics included.
    solutions: [{ permission: "can_manage_solutions", scope: forumRef.id }],
    polls: [{ permission: "can_manage", scope: forumRef.id }],
  },
});
