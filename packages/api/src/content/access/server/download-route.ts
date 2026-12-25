import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, eq } from "drizzle-orm";

import type { ContentId } from "../../ids";
import type { AnyContentModel, ContentModel } from "../../server/model";
import type { AnyContentTypeDefinition } from "../../types";

import { core_files } from "../../../database/files";
import { isStaff } from "../../../lib/check-staff-permission";
import { notConfidentialFile } from "../../../lib/confidential-files";
import { attachStoredFile } from "../../../lib/file-download";
import { buildRoute } from "../../../lib/route";
import { json } from "../../../modules/openapi";
import { contentTypeName } from "../../admin/labels";
import { parseContentId } from "../../ids";
import { contentRecordHasConfirmedFile } from "../../server/file-bindings";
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
import { contentRecordHasFile } from "./files";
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
 * (`bindContentAttachment`). Files of an unpublished language are only for the
 * record's author and editors. A reply is only as readable as its thread.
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
  /** Whose drafts, pending and removed records these are: their previews show the files. */
  const isAuthorOrEditor = async (
    c: Context,
    itemId: ContentId,
  ): Promise<boolean> => {
    const user = c.get("user");
    if (!user || !definition.visibility.enabled) return false;
    if ((await contentAuthorIds(c, model, itemId)).includes(user.id)) {
      return true;
    }

    return await canEditContentType(c, { definition, pluginId });
  };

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

      // A language that isn't published keeps its files to the record's author
      // and editors, even while the record itself is public.
      const belongs =
        (visible !== undefined &&
          (await contentRecordHasFile(c, accessModel, itemId, fileId, {
            published: true,
          }))) ||
        ((visible === undefined || (await isAuthorOrEditor(c, itemId))) &&
          (await contentRecordHasFile(c, accessModel, itemId, fileId)));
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
        .where(and(eq(core_files.id, fileId), notConfidentialFile()))
        .limit(1);
      if (!file || !c.get("core").storage?.adapter) return missing();

      const ownerField = definition.publicWrite.enabled
        ? definition.publicWrite.ownerField
        : null;
      if (ownerField) {
        const ownerColumn = columns[ownerField];
        const [record] = ownerColumn
          ? await c
              .get("db")
              .select({ owner: ownerColumn })
              .from(table)
              .where(eq(columns.id, itemId))
              .limit(1)
          : [];
        const byAuthor = file.userId !== null && record?.owner === file.userId;
        const byStaff =
          !byAuthor &&
          file.userId !== null &&
          ((await isStaff(c, { type: "admin", userId: file.userId })) ||
            (await isStaff(c, { type: "moderator", userId: file.userId })));
        const confirmed =
          !byAuthor &&
          !byStaff &&
          file.visibility === "private" &&
          (await contentRecordHasConfirmedFile(c, accessModel, itemId, fileId));
        if (!byAuthor && !byStaff && !confirmed) return missing();
      }

      const isImage = file.mimeType?.startsWith("image/") === true;
      if (
        !isImage &&
        !(await canAccessContentRecord(c, {
          action: "downloadAttachments",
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
        (await attachStoredFile(c, file, { inline: isImage })) ?? missing()
      );
    },
  });
};
