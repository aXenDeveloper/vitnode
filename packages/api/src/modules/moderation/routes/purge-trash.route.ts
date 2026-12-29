import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  purgeContentTrashEntries,
  resolveModeratorTrashScope,
} from "@/content/server/trash/bin";
import {
  zodContentTrashPurgeBody,
  zodContentTrashResults,
} from "@/content/trash";

import { json } from "../trash.schema";

/**
 * Permanently deletes up to 50 entries, each needing `can_purge_trashed` for
 * its container. Each item carries the descendant count the moderator
 * confirmed; a different count now refuses that item with
 * `CONTENT_TRASH_IMPACT_CHANGED`. A member with two-factor authentication
 * confirms it is them first.
 */
export const purgeTrashModerationRoute = buildRoute({
  confirmIdentity: true,
  route: {
    method: "post",
    path: "/trash/purge",
    description:
      "Permanently delete Recycle Bin entries in the containers the moderator may purge in",
    request: {
      body: {
        content: { "application/json": { schema: zodContentTrashPurgeBody } },
        required: true,
      },
    },
    responses: {
      200: json(zodContentTrashResults, "One outcome per entry"),
      401: { description: "Not signed in" },
      403: { description: "No purge grant, or identity confirmation required" },
    },
  },
  handler: async c => {
    if (!c.get("user")) {
      throw new HTTPException(401, { message: "Sign in first." });
    }
    const scope = await resolveModeratorTrashScope(c);
    if (!scope.types.some(type => type.purge !== null)) {
      throw new HTTPException(403, { message: "Forbidden" });
    }
    const { items } = c.req.valid("json");

    return c.json(
      { results: await purgeContentTrashEntries(c, scope, items) },
      200,
    );
  },
});
