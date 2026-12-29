import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  resolveModeratorTrashScope,
  restoreContentTrashEntries,
} from "@/content/server/trash/bin";
import {
  zodContentTrashRestoreBody,
  zodContentTrashResults,
} from "@/content/trash";

import { json } from "../trash.schema";

/**
 * Restores Recycle Bin entries within the moderator's scope, one outcome per
 * id. An entry outside their containers is reported as not found; one they
 * may only purge, as forbidden.
 */
export const restoreTrashModerationRoute = buildRoute({
  route: {
    method: "post",
    path: "/trash/restore",
    description:
      "Restore Recycle Bin entries in the containers the moderator may restore in",
    request: {
      body: {
        content: { "application/json": { schema: zodContentTrashRestoreBody } },
        required: true,
      },
    },
    responses: {
      200: json(zodContentTrashResults, "One outcome per entry"),
      401: { description: "Not signed in" },
      403: { description: "No restore grant" },
    },
  },
  handler: async c => {
    if (!c.get("user"))
      throw new HTTPException(401, { message: "Sign in first." });
    const scope = await resolveModeratorTrashScope(c);
    if (!scope.types.some(type => type.restore !== null)) {
      throw new HTTPException(403, { message: "Forbidden" });
    }
    const { ids } = c.req.valid("json");

    return c.json(
      { results: await restoreContentTrashEntries(c, scope, ids) },
      200,
    );
  },
});
