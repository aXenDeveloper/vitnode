import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../../types";
import type { ContentModel } from "../model";

import { core_content_trash } from "../../../database/content-trash";
import { checkStaffPermissionOfUser } from "../../../lib/check-staff-permission";
import { buildRoute } from "../../../lib/route";
import { contentTypeName } from "../../admin/labels";
import { zodContentConflict } from "../../conflicts";
import {
  CONTENT_PERMISSIONS,
  CONTENT_TRASH_REASON_MAX_LENGTH,
} from "../../const";
import { contentAdminStaffPermission } from "../../registry";
import { CONTENT_TRASH_CODES } from "../../trash-codes";
import { resolveContentActor } from "../actor";
import { withHttpErrors } from "../http-errors";
import {
  contentIdentifier,
  jsonBody,
  jsonResponse,
  readJson,
  readOptionalJson,
} from "../route-helpers";
import { contentTrashEffects } from "./effects";
import {
  ContentTrashRefusal,
  restoreTrashedContentRecord,
  trashContentRecord,
} from "./service";

const trashBody = z.strictObject({
  /** The version the person saw; an edit landing in between is a conflict. */
  expectedVersion: z.number().int().positive().optional(),
  reason: z.string().trim().max(CONTENT_TRASH_REASON_MAX_LENGTH).optional(),
});

const zodTrashResponse = z.object({
  changed: z.boolean(),
  entryId: z.number().int(),
  /** Echo it to `POST /{id}/untrash` to undo. */
  operationId: z.uuid(),
  expiresAt: z.iso.datetime(),
  id: z.union([z.number(), z.string()]),
});

/**
 * Whether the request may permanently delete a record of a content type with
 * `trash` through a legacy `DELETE` route: only when the signed-in admin also
 * holds the moderator grant `can_purge_trashed` for every container of the
 * type - the same permission the ModCP Recycle Bin purges with. Otherwise the
 * plain `can_delete` would be a way around the bin. `true` for every type
 * without `trash`, whose `DELETE` keeps its documented meaning.
 */
export const canHardDeleteContent = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  pluginId: string,
): Promise<boolean> => {
  if (!definition.trash.enabled) return true;
  const user = c.get("admin")?.user;
  if (!user) return false;

  // No `resource`: a grant limited to some forums does not count here.
  return await checkStaffPermissionOfUser(c, user, {
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.purgeTrashed,
    plugin: pluginId,
    type: "moderator",
  });
};

/**
 * Throws a `403` with `code: "CONTENT_TRASH_PURGE_REQUIRED"` unless
 * {@link canHardDeleteContent}. Server-only.
 */
export const assertContentHardDeleteAllowed = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  pluginId: string,
): Promise<void> => {
  if (await canHardDeleteContent(c, definition, pluginId)) return;

  throw new HTTPException(403, {
    res: new Response(
      JSON.stringify({
        code: "CONTENT_TRASH_PURGE_REQUIRED",
        contentTypeId: definition.id,
        message:
          "This content type has a Recycle Bin. Move the record to the bin; it is deleted for good from the Moderator CP's Recycle Bin.",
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
          operationId: outcome.entry.operationId,
          id,
        },
        200,
      );
    },
  });
};

/** How long after moving a record to the bin its admin may still undo it. */
export const CONTENT_TRASH_UNDO_MS = 15 * 60 * 1000;

const untrashBody = z.strictObject({
  /** The entry the trash created, from its `entryId`/`operationId`. */
  operationId: z.uuid(),
});

/**
 * `POST /{id}/untrash` on a content type's AdminCP module: the **Undo** of a
 * "Move to Recycle Bin" toast. Only for the admin who trashed the record, only
 * for that trash operation and only within {@link CONTENT_TRASH_UNDO_MS} of
 * it, with `can_trash` - anything else is a restore, which happens in the
 * ModCP Recycle Bin. Server-only.
 */
export const contentAdminUntrashRoute = <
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
      path: "/{id}/untrash",
      description: `Undo moving a ${name} to the Recycle Bin, as the admin who moved it`,
      request: { params: schemas.params, body: jsonBody(untrashBody) },
      responses: {
        200: jsonResponse(
          z.object({ id: z.union([z.number(), z.string()]) }),
          `${name} is back`,
        ),
        404: {
          description: `No such ${name} this admin moved to the bin in the last 15 minutes`,
        },
        409: { description: "Its parent is still in the Recycle Bin" },
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);
      const { operationId } = await readJson(c, untrashBody);
      const actor = resolveContentActor(c);
      const anyModel = model as never;
      const [entry] = await c
        .get("db")
        .select({
          trashedAt: core_content_trash.trashedAt,
          trashedBy: core_content_trash.trashedBy,
        })
        .from(core_content_trash)
        .where(eq(core_content_trash.operationId, operationId))
        .limit(1);
      if (
        !entry ||
        entry.trashedBy !== actor.userId ||
        Date.now() - entry.trashedAt.getTime() > CONTENT_TRASH_UNDO_MS
      ) {
        throw new HTTPException(404, { message: `${name} not found.` });
      }

      try {
        const outcome = await restoreTrashedContentRecord(
          c,
          { model: anyModel, pluginId },
          id,
          { actor, operationId },
        );
        await contentTrashEffects(
          c,
          { model: anyModel, pluginId },
          {
            action: "untrashed",
            actorUserId: actor.userId,
            isPublic: outcome.isPublic,
            operationId,
            row: outcome.row,
          },
        );
      } catch (error) {
        if (!(error instanceof ContentTrashRefusal)) throw error;
        throw new HTTPException(
          error.code === CONTENT_TRASH_CODES.parentTrashed ? 409 : 404,
          { message: error.code },
        );
      }

      return c.json({ id }, 200);
    },
  });
};
