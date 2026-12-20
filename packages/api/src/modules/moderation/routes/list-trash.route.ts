import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  listContentTrash,
  resolveModeratorTrashScope,
} from "@/content/server/trash/bin";

import {
  contentTrashWindow,
  json,
  zodContentTrashListQuery,
  zodContentTrashListResponse,
} from "../trash.schema";

/**
 * The ModCP Recycle Bin: trashed records of the content types and containers
 * the moderator may restore or purge in, newest first, with filters, title
 * search and cursor pagination. Each row says which of the two it allows.
 */
export const listTrashModerationRoute = buildRoute({
  route: {
    method: "get",
    path: "/trash",
    description:
      "List Recycle Bin entries the moderator may restore or purge, scoped to their containers",
    request: { query: zodContentTrashListQuery },
    responses: {
      200: json(zodContentTrashListResponse, "One page of the scoped bin"),
      401: { description: "Not signed in" },
      403: { description: "No Recycle Bin grant" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Sign in first." });
    const scope = await resolveModeratorTrashScope(c);
    if (scope.types.length === 0 && !scope.uninstalled) {
      throw new HTTPException(403, { message: "Forbidden" });
    }
    const query = c.req.valid("query");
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
        trashedBy: query.mine === "1" ? user.id : query.trashedBy,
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
