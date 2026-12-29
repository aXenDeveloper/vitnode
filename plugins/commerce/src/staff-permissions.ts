import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";

import { manifest } from "./manifest.gen";
export const staffPermissions = defineStaffPermissions(manifest, {
  admin: {
    store: [
      "can_orders",
      { permission: "can_refund", dependsOn: ["can_orders"] },
      "can_catalog",
      "can_view",
      { permission: "can_edit", dependsOn: ["can_view"] },
    ],
  },
});
export const admin = staffPermissions.admin.store;
