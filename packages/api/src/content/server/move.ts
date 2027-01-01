import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel, ContentModel } from "./model";
import type { ContentDatabase } from "./service";

import { contentAuthorStanding } from "../../lib/moderation/sanctions/load";
import { CONTENT_PERMISSIONS } from "../const";
import {
  canModerateContent,
  resolveContentRowContainer,
} from "../containers/server/policy";
import { ContentEngineError, ContentPublicWriteInputError } from "../errors";
import { parseContentId } from "../ids";
import { resolveContentActor } from "./actor";
import { withContentMoveAudit } from "./audit";
import { contentEditorialEffects } from "./editorial-effects";
import { emitContentEvent } from "./emit";
import { canEditContentType } from "./hidden-access";
import { withHttpErrors } from "./http-errors";
import { contentPublicStateOf } from "./page-cache";
import { contentPublicWriteOwnerOf } from "./public-write-authorization";
import { syncContentRecordSearch } from "./search-sync";

/** Where a record is filed: a container id, or a related record's id. */
export type ContentMoveTarget = number | string;

/**
 * The body of `POST /{id}/move`. `to` is a container id for a container field
 * and the related record's id for a relation; `expectedVersion` guards an
 * editorial record against a save that happened since it was read.
 */
export const zodContentMoveBody = z.strictObject({
  expectedVersion: z.number().int().positive().optional(),
  to: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  /** Fields of the definition's `move.with` to change in the same write. */
  values: z.record(z.string(), z.unknown()).optional(),
});

export interface ContentMoveResult {
  /** `false` when the record was already filed under exactly `to`. */
  changed: boolean;
  /** Where it was filed before. */
  from: ContentMoveTarget[];
  row: Record<string, unknown>;
}

const moveFieldOf = (definition: AnyContentTypeDefinition) => {
  const name = definition.move.field;
  const descriptor = name ? definition.fields[name] : undefined;
  if (!name || !descriptor) {
    throw new ContentEngineError("This content type has no `move`.", {
      contentTypeId: definition.id,
    });
  }

  return { descriptor, name };
};

/**
 * `to`, parsed as the identifier the moved field holds: a container id is a
 * number, a related record's id follows its content type's `idStrategy`.
 * `null` when it is not one, which a route answers with `400`.
 */
export const parseContentMoveTarget = (
  definition: AnyContentTypeDefinition,
  to: unknown,
): ContentMoveTarget | null => {
  const { descriptor } = moveFieldOf(definition);
  if (descriptor.kind === "relation") {
    return parseContentId(descriptor.target().idStrategy, to);
  }

  const value = typeof to === "string" ? Number(to) : to;

  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : null;
};

const asTargets = (value: unknown): ContentMoveTarget[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is ContentMoveTarget =>
      typeof item === "number" || typeof item === "string",
  );

/**
 * Where a record is filed now: one id, several for a `multiple` relation, none
 * when the field is empty.
 */
export const readContentMoveSource = async (
  c: Context,
  model: ContentModel<AnyContentTypeDefinition>,
  row: Record<string, unknown>,
): Promise<ContentMoveTarget[]> => {
  const { definition } = model;
  const { name } = moveFieldOf(definition);
  if (!definition.move.multiple) return asTargets(row[name]);

  const id = row.id as ContentId;
  const advanced = (await model.service(c).advanced(id)) as Record<
    string,
    unknown
  >;

  return asTargets(advanced[name]);
};

const sameTargets = (
  from: readonly ContentMoveTarget[],
  to: ContentMoveTarget,
): boolean => from.length === 1 && String(from[0]) === String(to);

/**
 * Files a record under `to` through the same write an edit takes - validation,
 * revision, search, caches, approvals and the `updated` event included - then
 * emits `moved`. A record in several categories ends up in exactly the one it
 * was moved to. Idempotent: moving a record where it already is changes
 * nothing. `null` when the record does not exist. Server-only.
 *
 * @throws {HTTPException} `400` for a target the field cannot hold (a missing
 * container, a container of another collection, a missing category), `409`
 * when an editorial record moved past `expectedVersion`.
 */
export const moveContentRecord = async (
  c: Context,
  model: ContentModel<AnyContentTypeDefinition>,
  {
    expectedVersion,
    id,
    pluginId,
    to,
    transact = async write =>
      await c.get("db").transaction(async tx => await write(tx)),
    values: alongside = {},
  }: {
    expectedVersion?: number;
    id: ContentId;
    pluginId: string;
    to: ContentMoveTarget;
    /** Runs the write in a transaction that also decides whether it may happen. */
    transact?: <TResult>(
      write: (tx: ContentDatabase) => Promise<TResult>,
    ) => Promise<TResult>;
    /** Changed along with the move: fields of `move.with` only. */
    values?: Record<string, unknown>;
  },
): Promise<ContentMoveResult | null> => {
  const { definition } = model;
  const { name } = moveFieldOf(definition);
  const anyModel = model as unknown as AnyContentModel;
  const service = model.service(c);

  const current = (await service.findRowById(id)) as null | Record<
    string,
    unknown
  >;
  if (!current) return null;

  const from = await readContentMoveSource(c, model, current);
  if (sameTargets(from, to)) return { changed: false, from, row: current };

  const target = { [name]: definition.move.multiple ? [to] : to };
  /** What the move writes, once the plugin's own rule let it through. */
  const guard = async (tx: ContentDatabase) => {
    const allowed = new Set(definition.move.with);
    const refused = Object.keys(alongside).find(key => !allowed.has(key));
    if (refused !== undefined) {
      throw new ContentPublicWriteInputError({
        contentTypeId: definition.id,
        field: refused,
        message: "This field cannot change with a move.",
      });
    }
    const values: Record<string, unknown> = {
      ...(Object.keys(alongside).length > 0
        ? definition.schemas.update.parse(alongside)
        : {}),
      ...target,
    };
    const result = await model.guardWrite?.(c, tx, {
      container: await resolveContentRowContainer(c, tx, definition, {
        ...current,
        ...target,
      }),
      current,
      operation: "move",
      values,
    });

    return {
      afterWrite: result?.afterWrite,
      values: { ...values, ...result?.values },
    };
  };
  const actor = resolveContentActor(c);

  const row = await withContentMoveAudit(
    c,
    definition,
    { field: name, from, to },
    async () => {
      if (definition.editorial.enabled && model.editorialService) {
        const outcome = await withHttpErrors(
          "update",
          async () =>
            await transact(async tx => {
              const { afterWrite, values } = await guard(tx);
              const updated = await model
                .editorialService?.(c, { pluginId })
                .update(id, values as never, {
                  actor,
                  expectedVersion:
                    expectedVersion ??
                    (typeof current.version === "number" ? current.version : 1),
                  tx,
                });
              if (updated) await afterWrite?.();

              return updated;
            }),
          { contentTypeId: definition.id, itemId: id, structured: true },
        );
        if (!outcome) return null;

        await contentEditorialEffects(c, definition, outcome, {
          model,
          pluginId,
        });

        return outcome.row;
      }

      const result = await withHttpErrors(
        "update",
        async () =>
          await transact(async tx => {
            const { afterWrite, values } = await guard(tx);
            const updated = await service.update(id, values as never, {
              tx,
            });
            if (updated) await afterWrite?.();

            return updated;
          }),
      );
      if (!result) return null;

      const updated = result.row as Record<string, unknown>;
      if (result.changedFields.length > 0) {
        await emitContentEvent(
          c,
          definition,
          "updated",
          { changedFields: result.changedFields, contentId: id },
          {
            pluginId,
            publicState: contentPublicStateOf(definition, updated, updated),
          },
        );
      }
      await syncContentRecordSearch(c, anyModel, {
        changedFields: result.changedFields,
        operation: "update",
        pluginId,
        row: updated,
      });

      return updated;
    },
  );
  if (!row) return null;

  await emitContentEvent(
    c,
    definition,
    "moved",
    { actorUserId: actor.userId, contentId: id, field: name, from, to },
    {
      pluginId,
      publicState: contentPublicStateOf(definition, current, row),
      row,
    },
  );

  return { changed: true, from, row };
};

/**
 * Whether the visitor may move this record to `to` from the site: staff with
 * the AdminCP `can_move`, or a moderator with `can_move` in both the container
 * the record is in and the one it would move to. Nobody moves their own record
 * while a sanction keeps them from posting. Server-only.
 */
export const canMoveContentRecord = async (
  c: Context,
  {
    model,
    pluginId,
    row,
    to,
  }: {
    model: ContentModel<AnyContentTypeDefinition>;
    pluginId: string;
    row: Record<string, unknown>;
    /** Leave out to ask whether the record may be moved anywhere at all. */
    to?: ContentMoveTarget;
  },
): Promise<boolean> => {
  const { definition } = model;
  const user = c.get("user");
  if (!user || !definition.move.enabled) return false;
  if (
    contentPublicWriteOwnerOf(definition, row) === user.id &&
    (await contentAuthorStanding(c, user.id)) !== "allowed"
  ) {
    return false;
  }
  if (
    await canEditContentType(c, {
      definition,
      permission: CONTENT_PERMISSIONS.move,
      pluginId,
    })
  ) {
    return true;
  }
  if (!definition.publicWrite.enabled) return false;

  const { name } = moveFieldOf(definition);
  const db = c.get("db");
  const may = async (values: Record<string, unknown>) =>
    await canModerateContent(c, {
      container: await resolveContentRowContainer(c, db, definition, values),
      definition,
      permission: CONTENT_PERMISSIONS.move,
      pluginId,
    });

  if (!(await may(row))) return false;
  if (to === undefined) return true;

  return await may({
    ...row,
    [name]: definition.move.multiple ? [to] : to,
  });
};
