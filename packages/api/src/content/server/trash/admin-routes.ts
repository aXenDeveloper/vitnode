import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../../types";
import type { ContentModel } from "../model";

import { checkStaffPermission } from "../../../lib/check-staff-permission";
import { coreStaffPermissions } from "../../../lib/core-staff-permissions";
import { buildRoute } from "../../../lib/route";
import { staffPermissionArgs } from "../../../lib/staff-permissions";
import { contentTypeName } from "../../admin/labels";
import { zodContentConflict } from "../../conflicts";
import {
  CONTENT_PERMISSIONS,
  CONTENT_TRASH_REASON_MAX_LENGTH,
} from "../../const";
import { contentAdminStaffPermission } from "../../registry";
import { resolveContentActor } from "../actor";
import { withHttpErrors } from "../http-errors";
import {
  contentIdentifier,
  jsonBody,
  jsonResponse,
  readOptionalJson,
} from "../route-helpers";
import { contentTrashEffects } from "./effects";
import { trashContentRecord } from "./service";

const trashBody = z.strictObject({
  /** The version the person saw; an edit landing in between is a conflict. */
  expectedVersion: z.number().int().positive().optional(),
  reason: z.string().trim().max(CONTENT_TRASH_REASON_MAX_LENGTH).optional(),
});

const zodTrashResponse = z.object({
  changed: z.boolean(),
  entryId: z.number().int(),
  expiresAt: z.iso.datetime(),
  id: z.union([z.number(), z.string()]),
});

/**
 * Whether the request may permanently delete a record of a content type with
 * `trash` through a legacy `DELETE` route: only an admin who may also purge
 * the Recycle Bin. Otherwise the plain `can_delete` would be a way around the
 * purge permission. `true` for every type without `trash`, whose `DELETE`
 * keeps its documented meaning.
 */
export const canHardDeleteContent = async (
  c: Context,
  definition: AnyContentTypeDefinition,
): Promise<boolean> =>
  !definition.trash.enabled ||
  (await checkStaffPermission(c, {
    ...staffPermissionArgs(
      coreStaffPermissions.admin.content_recycle_bin.canPurge,
    ),
    type: "admin",
  }));

/**
 * Throws a `403` with `code: "CONTENT_TRASH_PURGE_REQUIRED"` unless
 * {@link canHardDeleteContent}. Server-only.
 */
export const assertContentHardDeleteAllowed = async (
  c: Context,
  definition: AnyContentTypeDefinition,
): Promise<void> => {
  if (await canHardDeleteContent(c, definition)) return;

  throw new HTTPException(403, {
    res: new Response(
      JSON.stringify({
        code: "CONTENT_TRASH_PURGE_REQUIRED",
        contentTypeId: definition.id,
        message:
          "This content type has a Recycle Bin. Move the record to the bin, or ask an administrator who may purge it.",
      }),
      { headers: { "Content-Type": "application/json" }, status: 403 },
    ),
  });
};

/**
 * `POST /{id}/trash` on a content type's AdminCP module: moves one record to
 * the Recycle Bin with `can_trash`. Idempotent - trashing a trashed record
 * answers `changed: false` and keeps its expiry. Mounted for content types
 * with `trash`. Server-only.
 */
export const contentAdminTrashRoute = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition, schemas } = model;
  const name = contentTypeName(definition.id);

  return buildRoute({
    pluginId,
    adminStaffPermission: contentAdminStaffPermission(
      pluginId,
      definition,
      CONTENT_PERMISSIONS.trash,
    ),
    route: {
      method: "post",
      path: "/{id}/trash",
      description: `Move a ${name} to the Recycle Bin, where it can be restored until it is purged`,
      request: {
        params: schemas.params,
        body: { ...jsonBody(trashBody), required: false },
      },
      responses: {
        200: jsonResponse(zodTrashResponse, `${name} is in the Recycle Bin`),
        404: { description: `${name} not found` },
        409: jsonResponse(zodContentConflict, "The version moved"),
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);
      const { expectedVersion, reason } = await readOptionalJson(c, trashBody);
      const actor = resolveContentActor(c);
      const outcome = await withHttpErrors(
        "update",
        async () =>
          await trashContentRecord(c, { model: model as never, pluginId }, id, {
            actor,
            expectedVersion,
            reason: reason?.length ? reason : null,
          }),
        { contentTypeId: definition.id, itemId: id, structured: true },
      );
      if (!outcome) {
        throw new HTTPException(404, { message: `${name} not found.` });
      }
      if (outcome.changed) {
        await contentTrashEffects(
          c,
          { model: model as never, pluginId },
          {
            action: "trashed",
            actorUserId: actor.userId,
            expiresAt: outcome.entry.expiresAt,
            operationId: outcome.entry.operationId,
            row: outcome.row,
            trashedAt: outcome.entry.trashedAt,
            wasPublic: outcome.wasPublic,
          },
        );
      }

      return c.json(
        {
          changed: outcome.changed,
          entryId: outcome.entry.id,
          expiresAt: outcome.entry.expiresAt.toISOString(),
          id,
        },
        200,
      );
    },
  });
};
