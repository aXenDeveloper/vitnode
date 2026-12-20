import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { contentDefinitionOf } from "@/content/server/model";
import {
  contentTrashCovers,
  findScopedTrashEntries,
  resolveModeratorTrashScope,
} from "@/content/server/trash/bin";
import {
  contentTrashImpact,
  trashEntryContentId,
} from "@/content/server/trash/service";
import { zodContentTrashImpact } from "@/content/trash";

import { json, zodContentTrashIdParams } from "../trash.schema";

/**
 * What purging one entry would take with it - descendants by type, those in
 * the bin on their own, replies that move up and files that stay - so the
 * confirmation shows the real numbers and echoes `descendantCount` back.
 * Needs `can_purge_trashed` for the entry's container.
 */
export const trashImpactModerationRoute = buildRoute({
  route: {
    method: "get",
    path: "/trash/{id}/impact",
    description:
      "What a permanent purge of one Recycle Bin entry would delete with it",
    request: { params: zodContentTrashIdParams },
    responses: {
      200: json(zodContentTrashImpact, "The purge's impact"),
      401: { description: "Not signed in" },
      404: { description: "No such entry the moderator may purge" },
    },
  },
  handler: async c => {
    if (!c.get("user")) {
      throw new HTTPException(401, { message: "Sign in first." });
    }
    const { id } = c.req.valid("param");
    const scope = await resolveModeratorTrashScope(c);
    const entry = (await findScopedTrashEntries(c, scope, [id])).get(id);
    const type = entry
      ? scope.types.find(
          candidate =>
            contentDefinitionOf(candidate.model).id === entry.contentTypeId,
        )
      : undefined;
    const itemId =
      entry && type && contentTrashCovers(type, type.purge, entry)
        ? trashEntryContentId(type.model, entry.itemId)
        : null;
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
