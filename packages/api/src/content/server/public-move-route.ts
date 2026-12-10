import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";

import { buildRoute } from "../../lib/route";
import { canAccessContentRecord } from "../access/server/decide";
import { contentTypeName } from "../admin/labels";
import {
  canMoveContentRecord,
  moveContentRecord,
  parseContentMoveTarget,
  zodContentMoveBody,
} from "./move";
import { contentIdentifier, jsonBody, readJson } from "./route-helpers";

/**
 * `POST /{publicApi.path}/{id}/move`: file a record under another container or
 * category from the site (a topic into another forum), through the same write
 * the AdminCP Move action takes. Moderators need `can_move` both where the
 * record is and where it goes; staff with the AdminCP `can_move` may move any
 * record. Mounted for content types with `move` and `publicWrite`.
 * Server-only.
 */
export const contentPublicMoveRoute = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition, schemas } = model;
  const anyModel = model as unknown as ContentModel<AnyContentTypeDefinition>;
  const name = contentTypeName(definition.id);

  return buildRoute({
    pluginId,
    route: {
      method: "post",
      path: "/{id}/move",
      description: `Move a ${name} to another ${definition.move.field ?? "container"}, as a moderator`,
      request: {
        params: schemas.params,
        body: jsonBody(zodContentMoveBody),
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                changed: z.boolean(),
                id: schemas.params.shape.id,
              }),
            },
          },
          description: `${name} moved, or already there`,
        },
        400: { description: "Not a destination this record can be moved to" },
        401: { description: "Not signed in" },
        403: { description: `Not allowed to move this ${name} there` },
        404: { description: `${name} not found` },
        409: { description: "Saved by someone else since it was read" },
      },
    },
    handler: async c => {
      if (!c.get("user")) {
        throw new HTTPException(401, { message: "Sign in first." });
      }

      const id = contentIdentifier(c, definition);
      const body = await readJson(c, zodContentMoveBody);
      const to = parseContentMoveTarget(definition, body.to);
      if (to === null) {
        throw new HTTPException(400, {
          message: "That is not a destination this record can be moved to.",
        });
      }

      // A record the viewer may not read is the same 404 as one that does not
      // exist - moderators included, who act with their own roles.
      const [row] = (await c
        .get("db")
        .select()
        .from(model.table)
        .where(eq(model.columns.id as never, id))
        .limit(1)) as Record<string, unknown>[];
      if (
        !row ||
        !(await canAccessContentRecord(c, {
          action: "read",
          id,
          model,
        }))
      ) {
        throw new HTTPException(404, { message: `${name} not found.` });
      }

      if (
        !(await canMoveContentRecord(c, {
          model: anyModel,
          pluginId,
          row,
          to,
        }))
      ) {
        throw new HTTPException(403, {
          message: `You cannot move this ${name} there.`,
        });
      }

      const result = await moveContentRecord(c, anyModel, {
        expectedVersion: body.expectedVersion,
        id,
        pluginId,
        to,
      });
      if (!result) {
        throw new HTTPException(404, { message: `${name} not found.` });
      }

      return c.json({ changed: result.changed, id }, 200, {
        "Cache-Control": "private, no-store",
      });
    },
  });
};
