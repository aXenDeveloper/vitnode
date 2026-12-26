import { defineRoleSettings } from "@vitnode/api/lib/role-settings";

import { manifest } from "@/manifest.gen";

/** Authors with this role setting can start new courses without an AdminCP session. */
export const roleSettings = defineRoleSettings(manifest, {
  teaching: { create: { type: "boolean", default: false, guests: false } },
});
