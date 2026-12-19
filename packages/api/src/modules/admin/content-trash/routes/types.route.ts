import { buildRoute } from "@/builders";
import { resolveAdminTrashScope } from "@/content/server/trash/bin";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { json, zodContentTrashTypesResponse } from "../content-trash.schema";

/** The content types the admin's bin covers, and whether they may restore and purge. */
export const contentTrashTypesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.content_recycle_bin.canView,
  route: {
    method: "get",
    path: "/types",
    description:
      "The Recycle Bin's content types for this admin, and the actions they may take (Admin only)",
    responses: {
      200: json(zodContentTrashTypesResponse, "Types and permissions"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const scope = await resolveAdminTrashScope(c);

    return c.json(
      {
        canPurge: scope.canPurge,
        canRestore: scope.canRestore,
        types: scope.types.map(type => ({
          contentTypeId: type.model.definition.id,
          pluginId: type.pluginId,
          retentionDays: type.model.definition.trash.retentionDays,
        })),
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
