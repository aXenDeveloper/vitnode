import { buildRoute } from "@/builders";
import {
  findScopedTrashEntries,
  resolveAdminTrashScope,
} from "@/content/server/trash/bin";
import {
  contentTrashImpact,
  trashEntryContentId,
} from "@/content/server/trash/service";
import { zodContentTrashImpact } from "@/content/trash";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { json, zodContentTrashIdParams } from "../content-trash.schema";

/**
 * What purging one entry would take with it - descendants by type, those in
 * the bin on their own, replies that move up and files that stay - so the
 * confirmation can show the real numbers and echo `descendantCount` back.
 */
export const contentTrashImpactAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.content_recycle_bin.canPurge,
  route: {
    method: "get",
    path: "/{id}/impact",
    description:
      "What a permanent purge of one Recycle Bin entry would delete with it (Admin only)",
    request: { params: zodContentTrashIdParams },
    responses: {
      200: json(zodContentTrashImpact, "The purge's impact"),
      403: { description: "Access Denied" },
      404: { description: "No such entry the admin may see" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const scope = await resolveAdminTrashScope(c);
    const entry = (await findScopedTrashEntries(c, scope, [id])).get(id);
    const type = entry
      ? scope.types.find(
          candidate => candidate.model.definition.id === entry.contentTypeId,
        )
      : undefined;
    const itemId =
      entry && type ? trashEntryContentId(type.model, entry.itemId) : null;
    if (!type || itemId === null) {
      return c.json({ message: "Not found." }, 404);
    }

    const impact = await contentTrashImpact(c, { model: type.model }, itemId);

    return c.json(
      {
        ...impact,
        dependents: impact.dependents.map(dependent => ({
          ...dependent,
          latestExpiry: dependent.latestExpiry?.toISOString() ?? null,
        })),
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
