import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  listContentTrash,
  resolveModeratorTrashScope,
} from "@/content/server/trash/bin";
import {
  json,
  zodContentTrashListQuery,
  zodContentTrashListResponse,
} from "@/modules/admin/content-trash/content-trash.schema";

/**
 * The ModCP Recycle Bin: trashed records of the content types and containers
 * the moderator holds `can_restore_trashed` for. Moderators restore from
 * here; only administrators purge.
 */
export const listTrashModerationRoute = buildRoute({
  route: {
    method: "get",
    path: "/trash",
    description:
      "List Recycle Bin entries the moderator may restore, scoped to their containers",
    request: { query: zodContentTrashListQuery },
    responses: {
      200: json(zodContentTrashListResponse, "One page of the scoped bin"),
      401: { description: "Not signed in" },
      403: { description: "No restore grant" },
    },
  },
  handler: async c => {
    if (!c.get("user"))
      throw new HTTPException(401, { message: "Sign in first." });
    const scope = await resolveModeratorTrashScope(c);
    if (!scope.canRestore)
      throw new HTTPException(403, { message: "Forbidden" });
    const query = c.req.valid("query");
    const page = await listContentTrash(c, scope, {
      filters: {
        containerId: query.containerId,
        contentTypeIds: query.contentTypeId
          ?.split(",")
          .map(value => value.trim())
          .filter(Boolean),
        trashedBy: query.mine === "1" ? c.get("user")?.id : undefined,
      },
      query,
    });

    return c.json(page, 200, { "Cache-Control": "private, no-store" });
  },
});
