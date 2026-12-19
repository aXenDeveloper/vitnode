import { buildRoute } from "@/builders";
import {
  listContentTrash,
  resolveAdminTrashScope,
} from "@/content/server/trash/bin";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  contentTrashWindow,
  json,
  zodContentTrashListQuery,
  zodContentTrashListResponse,
} from "../content-trash.schema";

/**
 * The AdminCP Recycle Bin: trashed records of every content type the admin
 * may view, newest first, with filters, title search and cursor pagination.
 */
export const listContentTrashAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.content_recycle_bin.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "List records in the Recycle Bin that the admin may view (Admin only)",
    request: { query: zodContentTrashListQuery },
    responses: {
      200: json(zodContentTrashListResponse, "One page of the Recycle Bin"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const scope = await resolveAdminTrashScope(c);
    const now = new Date();
    const page = await listContentTrash(c, scope, {
      filters: {
        containerId: query.containerId,
        contentTypeIds: query.contentTypeId
          ?.split(",")
          .map(value => value.trim())
          .filter(Boolean),
        expiresBefore: query.expiresWithin
          ? contentTrashWindow(query.expiresWithin, now, 1)
          : query.expiresBefore
            ? new Date(query.expiresBefore)
            : undefined,
        trashedBy:
          query.mine === "1" ? c.get("admin")?.user.id : query.trashedBy,
        trashedFrom: query.trashedWithin
          ? contentTrashWindow(query.trashedWithin, now, -1)
          : query.trashedFrom
            ? new Date(query.trashedFrom)
            : undefined,
        trashedTo: query.trashedTo ? new Date(query.trashedTo) : undefined,
      },
      query,
    });

    return c.json(page, 200, { "Cache-Control": "private, no-store" });
  },
});
