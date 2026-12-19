import { buildRoute } from "@/builders";
import {
  purgeContentTrashEntries,
  resolveAdminTrashScope,
} from "@/content/server/trash/bin";
import {
  zodContentTrashPurgeBody,
  zodContentTrashResults,
} from "@/content/trash";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { json } from "../content-trash.schema";

/**
 * Permanently deletes up to 50 entries. Each item carries the descendant
 * count the admin confirmed; a different count now refuses that item with
 * `CONTENT_TRASH_IMPACT_CHANGED`. Asks a member with two-factor
 * authentication to confirm it is them first.
 */
export const purgeContentTrashAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.content_recycle_bin.canPurge,
  confirmIdentity: true,
  route: {
    method: "post",
    path: "/purge",
    description:
      "Permanently delete records from the Recycle Bin, with what they take along (Admin only)",
    request: {
      body: {
        content: { "application/json": { schema: zodContentTrashPurgeBody } },
        required: true,
      },
    },
    responses: {
      200: json(zodContentTrashResults, "One outcome per entry"),
      403: { description: "Access Denied, or identity confirmation required" },
    },
  },
  handler: async c => {
    const { items } = c.req.valid("json");
    const scope = await resolveAdminTrashScope(c);
    const results = await purgeContentTrashEntries(c, scope, items);

    return c.json({ results }, 200);
  },
});
