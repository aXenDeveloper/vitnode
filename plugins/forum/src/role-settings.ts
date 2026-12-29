import { defineRoleSettings } from "@vitnode/api/lib/role-settings";

import { manifest } from "@/manifest.gen";

/**
 * The forum's settings in AdminCP → Users → Roles → edit role → Forum. Both
 * are on for every role until an admin turns them off; a member's roles
 * together decide, and they still need access to the topic's forum. Guests
 * never get either.
 */
export const roleSettings = defineRoleSettings(manifest, {
  polls: {
    /** Add a poll to a new topic, and edit or remove it before the first vote. */
    start: { type: "boolean", default: true, guests: false },
    /** Vote in polls. */
    vote: { type: "boolean", default: true, guests: false },
  },
});
