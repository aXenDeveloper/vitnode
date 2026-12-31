import type { ModeratorStaffPermissionRef } from "./staff-permissions";

import { checkStaffPermission } from "./check-staff-permission";
import { bindQueries } from "./query-resource";
import { staffPermissionArgs } from "./staff-permissions";

/** Public member routes only. AdminCP authentication is a separate boundary. */
export const memberQueries = bindQueries(c => {
  const user = c.get("user");
  if (!user) return null;

  return {
    user,
    db: c.get("db"),
    can: async (ref: ModeratorStaffPermissionRef) =>
      checkStaffPermission(c, {
        ...staffPermissionArgs(ref),
        type: "moderator",
      }),
  };
});
