import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, eq, isNull } from "drizzle-orm";

import type { ContentId } from "../../ids";
import type { AnyContentModel, ContentModel } from "../../server/model";
import type { AnyContentTypeDefinition } from "../../types";

import { core_files } from "../../../database/files";
import { attachStoredFile } from "../../../lib/file-download";
import { buildRoute } from "../../../lib/route";
import { json } from "../../../modules/openapi";
import { contentTypeName } from "../../admin/labels";
import { parseContentId } from "../../ids";
import {
  canEditContentType,
  canViewHiddenContentRecord,
  contentAuthorIds,
} from "../../server/hidden-access";
import { contentDefinitionOf } from "../../server/model";
import { createContentParentVisibility } from "../../server/parent-visibility";
import {
  contentPublicReadCondition,
  publicationColumns,
} from "../../server/publication";
import { resolveContentThreadRoot } from "../../server/thread-access";
import { CONTENT_ACCESS_REQUIRED_CODE } from "../const";
import { canAccessContentRecord } from "./decide";
import { findContentFileOrigins } from "./file-origin";
import { contentFileAccessAction, contentRecordHasFile } from "./files";
import {
  CONTENT_ACCESS_PRIVATE_HEADERS,
  zodContentAccessRequired,
} from "./http";
import { contentAccessCondition } from "./source";

/**
 * Whether the reader may open what the record hangs off, by the rule every
 * other read of it follows: a published and visible parent, or a hidden thread
 * root this reader may see. `true` for a record that has no such parent.
 */
const isParentReadable = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
): Promise<boolean> => {
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const parent = createContentParentVisibility(c, definition, columns);
  if (!parent) return true;

  const { enabled: threaded, rootField } = definition.thread;
  const table: PgTable = model.table;
  const [row] = await c
    .get("db")
    .select({
      ...parent.selection,
      root: threaded ? columns[rootField] : columns.id,
    })
    .from(table)
    .where(eq(columns.id, itemId))
    .limit(1);
  if (!row) return false;
  if ((await parent.visible([row])).length > 0) return true;

  return (
    threaded &&
    (await resolveContentThreadRoot(c, definition, row.root)) !== null
  );
};

/**
 * `GET /{publicApi.path}/{id}/files/{fileId}`: one file of one record, for a
 * reader the record's access rules let in - images with `read`, anything else
 * with `downloadAttachments` as well. The file has to belong to the record
 * (a file field, or a rich-text document of it), whatever id the URL names, and
 * come from its author, from staff, or from a confirmation of this very place
 * (`bindContentAttachment`). Files of an unpublished language, or of a field
 * outside `publicApi.fields`, are only for the record's author and editors. A
 * reply is only as readable as its thread.
 * Private files leave storage only through here. Plugins do not call this
 * directly; `buildContentPublicModule` mounts it.
 */
export const contentFileDownloadRoute = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition } = model;
  const name = contentTypeName(definition.id);
  const accessModel = model as unknown as AnyContentModel;
  const writesRecord = async (
    c: Context,
    itemId: ContentId,
  ): Promise<boolean> => {
    const user = c.get("user");
    if (!user) return false;
    if ((await contentAuthorIds(c, model, itemId)).includes(user.id)) {
      return true;
    }

    return await canEditContentType(c, { definition, pluginId });
  };
  /** Whose drafts, pending and removed records these are: their previews show the files. */
  const isAuthorOrEditor = async (
    c: Context,
    itemId: ContentId,
  ): Promise<boolean> =>
    definition.visibility.enabled && (await writesRecord(c, itemId));

  return buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/{id}/files/{fileId}",
      description: `Download one file of a ${name}, when the reader may read it - and, for anything but an image, download its attachments`,
      request: {
        params: z.object({
          fileId: z.coerce.number().int().positive(),
          id: z.string().min(1).max(64),
        }),
      },
      responses: {
        200: {
          content: {
            "application/octet-stream": {
              schema: z.string().openapi({ format: "binary", type: "string" }),
            },
          },
          description: "The file",
        },
        403: json(
          zodContentAccessRequired,
          "The reader may read the record but not download its attachments",
        ),
        404: {
          description:
            "No such record, no such file, or nothing the reader may read",
        },
      },
    },
    handler: async c => {
      const { fileId, id } = c.req.valid("param");
      const itemId = parseContentId(definition.idStrategy, id);
      const missing = () =>
        c.json(
          { message: "File not found." },
          404,
          CONTENT_ACCESS_PRIVATE_HEADERS,
        );
      if (itemId === null) return missing();

      // Published and readable now, in any language, so a record without a
      // default translation still resolves. A hidden one only for those who may
      // see it, any other record only for its author and editors.
      const columns = model.columns as Record<string, PgColumn>;
      const table: PgTable = model.table;
      const published = publicationColumns(definition, columns);
      const access = await contentAccessCondition(c, accessModel, "read");
      const [visible] = await c
        .get("db")
        .select({ id: columns.id })
        .from(table)
        .where(
          and(
            eq(columns.id, itemId),
            contentPublicReadCondition(published, {}),
            access,
          ),
        )
        .limit(1);
      // The fallback reaches records the public read leaves out - hidden ones,
      // and drafts an editor previews - but never one in the Recycle Bin:
      // hidden-content access does not reach the bin, whoever asks.
      const notTrashed =
        visible !== undefined || published.trashedAt === undefined
          ? true
          : (
              await c
                .get("db")
                .select({ id: columns.id })
                .from(table)
                .where(and(eq(columns.id, itemId), isNull(published.trashedAt)))
                .limit(1)
            ).length > 0;
      if (!notTrashed) return missing();
      const [hidden] =
        visible === undefined
          ? await c
              .get("db")
              .select({ id: columns.id })
              .from(table)
              .where(
                and(
                  eq(columns.id, itemId),
                  contentPublicReadCondition(published, { hidden: true }),
                ),
              )
              .limit(1)
          : [];
      const readable =
        visible !== undefined ||
        ((await (hidden === undefined
          ? isAuthorOrEditor(c, itemId)
          : canViewHiddenContentRecord(c, {
              contentTypeId: definition.id,
              itemId,
            }))) &&
          (await canAccessContentRecord(c, {
            action: "read",
            id: itemId,
            model: accessModel,
          })));
      if (!readable) return missing();
      if (!(await isParentReadable(c, accessModel, itemId))) return missing();

      // A field that public reads leave out, and a language that isn't
      // published, keep their files to the record's author and editors, even
      // while the record itself is public.
      const belongs =
        (visible !== undefined &&
          (await contentRecordHasFile(c, accessModel, itemId, fileId, {
            exposed: true,
            published: true,
          }))) ||
        ((visible === undefined || (await writesRecord(c, itemId))) &&
          (await contentRecordHasFile(c, accessModel, itemId, fileId, {
            published: visible !== undefined && !definition.visibility.enabled,
          })));
      if (!belongs) return missing();

      const [file] = await c
        .get("db")
        .select({
          key: core_files.key,
          mimeType: core_files.mimeType,
          name: core_files.name,
          userId: core_files.userId,
          visibility: core_files.visibility,
        })
        .from(core_files)
        .where(eq(core_files.id, fileId))
        .limit(1);
      if (!file || !c.get("core").storage?.adapter) return missing();

      const comesFrom = await findContentFileOrigins(c, accessModel, [
        { file: { ...file, id: fileId }, itemId },
      ]);
      if (!comesFrom(itemId, fileId)) return missing();

      const action = contentFileAccessAction(file.mimeType);
      if (
        action !== "read" &&
        !(await canAccessContentRecord(c, {
          action,
          id: itemId,
          model: accessModel,
        }))
      ) {
        return c.json(
          { accessRequired: true as const, code: CONTENT_ACCESS_REQUIRED_CODE },
          403,
          CONTENT_ACCESS_PRIVATE_HEADERS,
        );
      }

      return (
        (await attachStoredFile(c, file, { inline: action === "read" })) ??
        missing()
      );
    },
  });
};
