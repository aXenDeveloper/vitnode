import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { contentDefinitionOf } from "@/content/server/model";
import { resolveModeratorTrashScope } from "@/content/server/trash/bin";

import { json, zodContentTrashTypesResponse } from "../trash.schema";

/** The content types the moderator's bin covers, and what they may do with each. */
export const trashTypesModerationRoute = buildRoute({
  route: {
    method: "get",
    path: "/trash/types",
    description:
      "The Recycle Bin's content types for this moderator, and whether they may restore and purge",
    responses: {
      200: json(zodContentTrashTypesResponse, "Types and permissions"),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    if (!c.get("user")) {
      throw new HTTPException(401, { message: "Sign in first." });
    }
    const scope = await resolveModeratorTrashScope(c);
    const types = scope.types.map(type => {
      const definition = contentDefinitionOf(type.model);

      return {
        canPurge: type.purge !== null,
        canRestore: type.restore !== null,
        contentTypeId: definition.id,
        pluginId: type.pluginId,
        retentionDays: definition.trash.retentionDays,
      };
    });

    return c.json(
      {
        canPurge: types.some(type => type.canPurge),
        canRestore: types.some(type => type.canRestore),
        types,
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
