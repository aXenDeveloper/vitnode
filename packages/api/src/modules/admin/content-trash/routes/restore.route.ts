import { buildRoute } from "@/builders";
import {
  resolveAdminTrashScope,
  restoreContentTrashEntries,
} from "@/content/server/trash/bin";
import {
  zodContentTrashRestoreBody,
  zodContentTrashResults,
} from "@/content/trash";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { json } from "../content-trash.schema";

/**
 * Restores up to 50 entries, each in its own transaction, and answers one
 * outcome per id: restored, or the code that refused it. Ids the admin may
 * not see are reported as not found.
 */
export const restoreContentTrashAdminRoute = buildRoute({
  adminStaffPermission:
    coreStaffPermissions.admin.content_recycle_bin.canRestore,
  route: {
    method: "post",
    path: "/restore",
    description:
      "Restore records from the Recycle Bin with the state they had before (Admin only)",
    request: {
      body: {
        content: { "application/json": { schema: zodContentTrashRestoreBody } },
        required: true,
      },
    },
    responses: {
      200: json(zodContentTrashResults, "One outcome per entry"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { ids } = c.req.valid("json");
    const scope = await resolveAdminTrashScope(c);
    const results = await restoreContentTrashEntries(c, scope, ids);

    return c.json({ results }, 200);
  },
});
