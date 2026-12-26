import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, or, sql } from "drizzle-orm";

import type { ImageVariant } from "../../../lib/shared/images";
import type { ContentFileDescriptor } from "../../files";
import type { ContentId } from "../../ids";
import type { AnyContentModel } from "../../server/model";
import type { AnyContentTypeDefinition } from "../../types";
import type { ContentAccessFlags } from "../policy";

import { core_files } from "../../../database/files";
import { CONFIG } from "../../../lib/config";
import { storageUrlOf } from "../../../lib/storage-url";
import {
  storedImagePlaceholderOf,
  storedImageVariantsOf,
} from "../../../models/storage-image-variants";
import { contentIdKey, parseContentId } from "../../ids";
import {
  DELETED_ATTRS,
  fileSources,
  jsonbColumnsOf,
  referencesFile,
  UPLOAD_NODE_TYPES,
} from "../../server/file-documents";
import { contentDefinitionOf, findContentModel } from "../../server/model";
import {
  contentTranslationPublicationColumns,
  publishedCondition,
} from "../../server/publication";
import { contentRecordAccessFlags } from "./decide";
import { findContentFileOrigins } from "./file-origin";
import { contentAccessSourceOf } from "./source";

/**
 * What a reader needs on a record to open one of its files, from the MIME type
 * in `core_files`: `read` for an image, `downloadAttachments` on top of it for
 * anything else, audio, video and an unknown type included.
 *
 * Documents, file fields and the download route all ask here, so they agree.
 * Never pass a type a client or a document supplied.
 */
export const contentFileAccessAction = (
  storedMimeType: null | string | undefined,
): "downloadAttachments" | "read" =>
  storedMimeType?.startsWith("image/") === true
    ? "read"
    : "downloadAttachments";

interface FileFacts {
  /** A replacement keeps its ID but gets a fresh storage key. */
  libraryUrl: string | null;
  isImage: boolean;
  /** The ThumbHash recorded at upload, for a blurred preview. */
  placeholder: null | string;
  /** Who uploaded it. */
  userId: null | number;
  /** Smaller public copies for `srcset`; never for a private file. */
  variants: ImageVariant[];
  visibility: "private" | "public";
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const positiveId = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

const isUploadNode = (node: Record<string, unknown>): boolean =>
  typeof node.type === "string" && UPLOAD_NODE_TYPES.has(node.type);

/**
 * Whether a node points at a stored file, or did until the file was deleted.
 * An upload node that does neither is an external embed, which no rule covers.
 */
const namesStoredFile = (
  node: Record<string, unknown>,
  attrs: Record<string, unknown>,
): boolean =>
  (attrs.fileId !== undefined && attrs.fileId !== null) ||
  (attrs.deleted === true && isUploadNode(node));

/** Calls `visit` for every node of a document that has attributes. */
const eachNodeWithAttrs = (
  value: unknown,
  visit: (
    node: Record<string, unknown>,
    attrs: Record<string, unknown>,
  ) => void,
): void => {
  if (Array.isArray(value)) {
    for (const item of value) eachNodeWithAttrs(item, visit);

    return;
  }
  if (!isRecord(value)) return;
  if (isRecord(value.attrs)) visit(value, value.attrs);
  if (Array.isArray(value.content)) eachNodeWithAttrs(value.content, visit);
};

/** The files a document's upload nodes name - what the download route can serve. */
export const richTextUploadFileIdsOf = (value: unknown): Set<number> => {
  const into = new Set<number>();
  eachNodeWithAttrs(value, (node, attrs) => {
    const id = isUploadNode(node) ? positiveId(attrs.fileId) : null;
    if (id !== null) into.add(id);
  });

  return into;
};

const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [value];

/** The files one node names. SQL finds `fileId: [7]` too, and so does this. */
const namedFileIdsOf = (attrs: Record<string, unknown>): number[] =>
  asList(attrs.fileId)
    .map(positiveId)
    .filter(id => id !== null);

/**
 * Every file id the documents inside `value` name, on any node and at any
 * depth. Finds what `referencesFile` finds in the stored JSON, and so what the
 * download route serves: SQL also looks inside an array, so `fileId: [7]` names
 * file 7. A write checks these ids before it stores the document.
 */
export const richTextFileIdsOf = (value: unknown): Set<number> => {
  const into = new Set<number>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);

      return;
    }
    if (!isRecord(node)) return;
    for (const attrs of asList(node.attrs)) {
      if (!isRecord(attrs)) continue;
      for (const fileId of asList(attrs.fileId)) {
        const id = positiveId(fileId);
        if (id !== null) into.add(id);
      }
    }
    for (const child of Object.values(node)) walk(child);
  };
  walk(value);

  return into;
};

/**
 * The URL a protected file is served from: the content type's own download
 * route, which checks the reader's access to the record every time. The same
 * for every reader, so a response carrying it may still be cached where the
 * rest of it allows.
 */
export const contentProtectedFileUrl = ({
  fileId,
  itemId,
  pluginId,
  publicPath,
}: {
  fileId: number;
  itemId: ContentId;
  pluginId: string;
  publicPath: string;
}): string =>
  `${CONFIG.api.origin.replace(/\/$/, "")}/api/${pluginId}/content/${publicPath}/${encodeURIComponent(contentIdKey(itemId))}/files/${fileId}`;

const readFileFacts = async (
  c: Context,
  ids: readonly number[],
): Promise<Map<number, FileFacts>> => {
  if (ids.length === 0) return new Map();
  const rows = await c
    .get("db")
    .select({
      id: core_files.id,
      key: core_files.key,
      metadata: core_files.metadata,
      mimeType: core_files.mimeType,
      userId: core_files.userId,
      visibility: core_files.visibility,
    })
    .from(core_files)
    .where(inArray(core_files.id, [...ids]));

  return new Map(
    rows.map(row => {
      const isImage = contentFileAccessAction(row.mimeType) === "read";

      return [
        row.id,
        {
          isImage,
          libraryUrl:
            row.metadata?.library === true && row.visibility === "public"
              ? storageUrlOf(c, row.key)
              : null,
          placeholder: isImage ? storedImagePlaceholderOf(row.metadata) : null,
          userId: row.userId,
          variants:
            isImage && row.visibility === "public"
              ? storedImageVariantsOf(row.metadata).flatMap(variant => {
                  const src = storageUrlOf(c, variant.key);

                  return src === null ? [] : [{ src, width: variant.width }];
                })
              : [],
          visibility: row.visibility,
        },
      ];
    }),
  );
};

/**
 * Rewrites the files of public rows for the reader: a private file's URL
 * becomes the authorized download route, and an attachment (anything but an
 * image) the reader may not download loses its name, size and link - in file
 * fields and in rich-text documents alike. Images follow `read`; a reader
 * who can read the record sees them, and can save what they see. A private
 * file the record may not serve (`findContentFileOrigins`) is hidden from
 * everyone, images included, because its link would answer 404. A
 * rich-text image also gets the `variants` (smaller public copies, for
 * `srcset`) and `placeholder` (a ThumbHash) its upload recorded; whatever
 * the stored document said for those two is dropped.
 *
 * What a file is comes from its `core_files` row, never from the document: a
 * PDF in an `image` node is an attachment. A file without a row counts as one
 * too, and a reader who may download gets the deleted-file placeholder for it.
 *
 * Runs on every public read after the file descriptors are resolved.
 * Server-only.
 */
export const protectContentPublicRowFiles = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> => {
  if (!definition.publicApi.enabled || rows.length === 0) return rows;
  const registered = findContentModel(
    c.get("core")?.contentModels ?? [],
    definition.id,
  );
  if (!registered) return rows;

  const exposed = new Set(definition.publicApi.fields);
  const fileFields: string[] = [];
  const richFields: string[] = [];
  for (const [name, field] of Object.entries(definition.fields)) {
    if (!exposed.has(name)) continue;
    if (field.kind === "file") fileFields.push(name);
    if (field.kind === "richText") richFields.push(name);
  }
  if (fileFields.length === 0 && richFields.length === 0) return rows;

  const idsByRow = rows.map(() => new Set<number>());
  let hasStoredFiles = false;
  let hasUploads = false;
  for (const [index, row] of rows.entries()) {
    const ids = idsByRow[index];
    for (const name of fileFields) {
      const value = row[name];
      for (const item of Array.isArray(value) ? value : [value]) {
        const id = positiveId(isRecord(item) ? item.id : item);
        if (id !== null) ids.add(id);
      }
    }
    for (const name of richFields) {
      eachNodeWithAttrs(row[name], (node, attrs) => {
        hasUploads ||= isUploadNode(node);
        if (!namesStoredFile(node, attrs)) return;
        hasStoredFiles = true;
        for (const id of namedFileIdsOf(attrs)) ids.add(id);
      });
    }
  }
  const ids = new Set(idsByRow.flatMap(named => [...named]));
  if (ids.size === 0 && !hasStoredFiles && !hasUploads) return rows;

  const facts = await readFileFacts(c, [...ids]);
  const itemIds = rows.map(row =>
    parseContentId(definition.idStrategy, row.id),
  );
  // `null` when no rule can apply to this content type.
  const flags: Map<string, ContentAccessFlags> | null =
    (ids.size > 0 || hasStoredFiles) &&
    contentAccessSourceOf(c, registered.model)
      ? await contentRecordAccessFlags(
          c,
          registered.model,
          itemIds.filter(id => id !== null),
        )
      : null;

  const comesFrom = await findContentFileOrigins(
    c,
    registered.model,
    itemIds.flatMap((itemId, index) =>
      itemId === null
        ? []
        : [...idsByRow[index]].flatMap(id => {
            const fact = facts.get(id);

            return fact?.visibility === "private"
              ? [{ file: { ...fact, id }, itemId }]
              : [];
          }),
    ),
  );

  return rows.map((row, index) => {
    const itemId = itemIds[index];
    // A record the rules can't be read for is closed, as on the download route.
    const canDownload =
      flags === null ||
      (itemId !== null &&
        flags.get(contentIdKey(itemId))?.canDownloadAttachments === true);
    // A public file has its own address, which no check here can take back.
    const isForeign = (id: number): boolean =>
      facts.get(id)?.visibility === "private" &&
      (itemId === null || !comesFrom(itemId, id));
    const isDenied = (
      fact: FileFacts | undefined,
      named: readonly number[],
    ): boolean =>
      (!canDownload && fact?.isImage !== true) || named.some(isForeign);
    const urlOf = (fileId: number): string =>
      itemId === null
        ? ""
        : contentProtectedFileUrl({
            fileId,
            itemId,
            pluginId: registered.pluginId,
            publicPath: definition.publicApi.path,
          });

    const fixDescriptor = (descriptor: unknown): unknown => {
      if (!isRecord(descriptor)) return descriptor;
      const id = positiveId(descriptor.id);
      if (id === null) return descriptor;
      const fact = facts.get(id);

      if (isDenied(fact, [id])) {
        return {
          id,
          mimeType: null,
          name: "",
          restricted: true,
          size: 0,
          url: "",
        } satisfies ContentFileDescriptor;
      }

      return fact?.visibility === "private"
        ? { ...descriptor, url: urlOf(id) }
        : descriptor;
    };

    const fixNode = (node: unknown): unknown => {
      if (Array.isArray(node)) return node.map(fixNode);
      if (!isRecord(node)) return node;

      const next: Record<string, unknown> = { ...node };
      if (Array.isArray(node.content)) next.content = node.content.map(fixNode);

      if (!isRecord(node.attrs)) return next;
      const id = positiveId(node.attrs.fileId);
      const fact = id === null ? undefined : facts.get(id);
      const isUpload = isUploadNode(node);

      if (
        namesStoredFile(node, node.attrs) &&
        isDenied(fact, namedFileIdsOf(node.attrs))
      ) {
        // A plugin's own node keeps its content and loses what it says about
        // the file.
        if (!isUpload) return { ...next, attrs: {} };
        // Its file is gone, and the name it had is still not for this reader.
        if (node.attrs.deleted === true) {
          return { attrs: { ...DELETED_ATTRS }, type: node.type };
        }

        return {
          attrs: {
            fileId: null,
            mimeType: null,
            name: null,
            restricted: true,
            size: null,
            src: null,
          },
          type: "attachment",
        };
      }
      if (!isUpload) return next;

      // Only the file record vouches for these two: an author cannot point
      // `srcset` somewhere else through the stored document.
      const {
        placeholder: _placeholder,
        variants: _variants,
        ...stored
      } = node.attrs;
      let attrs: Record<string, unknown> = stored;
      if (node.type === "image" && fact) {
        attrs = {
          ...stored,
          ...(fact.placeholder ? { placeholder: fact.placeholder } : {}),
          ...(fact.variants.length > 0 ? { variants: fact.variants } : {}),
        };
      }
      if (id !== null && !fact) attrs = { ...attrs, ...DELETED_ATTRS };
      if (fact?.libraryUrl) attrs = { ...attrs, src: fact.libraryUrl };
      if (id !== null && fact?.visibility === "private") {
        attrs = { ...attrs, src: urlOf(id) };
      }

      return { ...next, attrs };
    };

    const patched: Record<string, unknown> = { ...row };
    for (const name of fileFields) {
      const value = row[name];
      patched[name] = Array.isArray(value)
        ? value.map(fixDescriptor)
        : fixDescriptor(value);
    }
    for (const name of richFields) patched[name] = fixNode(row[name]);

    return patched;
  });
};

/** The languages of the record that are published, for its translation table. */
const publishedLanguages = (
  model: AnyContentModel,
  table: PgTable,
): SQL | undefined => {
  const definition = contentDefinitionOf(model);
  if (table !== model.translationTable || !definition.publication.enabled) {
    return undefined;
  }

  return publishedCondition(
    contentTranslationPublicationColumns(
      definition,
      model.translationColumns as Record<string, PgColumn>,
    ),
  );
};

/** The columns and tables of fields that public reads leave out. */
const unexposedOf = (model: AnyContentModel) => {
  const { fields, publicApi } = contentDefinitionOf(model);
  const exposed = new Set(publicApi.fields);
  const columns = new Set<PgColumn>();
  const tables = new Set<unknown>();
  const { junctions, repeatables } = model.advancedTables as unknown as Record<
    "junctions" | "repeatables",
    Record<string, unknown>
  >;
  for (const name of Object.keys(fields)) {
    if (exposed.has(name)) continue;
    for (const stored of [model.columns, model.translationColumns]) {
      const column = (stored as null | Record<string, PgColumn>)?.[name];
      if (column) columns.add(column);
    }
    for (const side of [junctions[name], repeatables[name]]) {
      if (side) tables.add(side);
    }
  }

  return { columns, tables };
};

/**
 * Whether `fileId` belongs to the record: one of its file fields holds it, or
 * one of its rich-text documents (any language, any repeatable row) names it.
 * A file id a client sends never proves anything on its own.
 *
 * With `published`, a language that isn't published doesn't count. With
 * `exposed`, neither does a field outside `publicApi.fields`: a reader never
 * learns what it holds.
 */
export const contentRecordHasFile = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
  fileId: number,
  {
    exposed = false,
    published = false,
  }: { exposed?: boolean; published?: boolean } = {},
): Promise<boolean> => {
  const db = c.get("db");
  const unexposed = exposed ? unexposedOf(model) : null;
  const counts = (column: PgColumn) => !unexposed?.columns.has(column);
  for (const { table, itemId: owner, files } of fileSources(model, true)) {
    if (!owner || unexposed?.tables.has(table)) continue;
    const matches = or(
      ...(files ?? []).filter(counts).map(column => eq(column, fileId)),
      ...jsonbColumnsOf(table)
        .filter(counts)
        .map(column => referencesFile(column, [fileId])),
    );
    if (!matches) continue;
    const [row] = await db
      .select({ one: sql`1` })
      .from(table)
      .where(
        and(
          eq(owner, itemId),
          matches,
          published ? publishedLanguages(model, table) : undefined,
        ),
      )
      .limit(1);
    if (row) return true;
  }
  return false;
};

/**
 * Whether new files of this content type are stored privately: it has access
 * rules and the storage adapter can keep files private. Existing files stay
 * where they are until an administrator protects them.
 */
export const contentUploadVisibility = (
  c: Context,
  model: AnyContentModel,
): "private" | "public" =>
  contentAccessSourceOf(c, model) !== null &&
  (
    c.get("storage") as { supportsPrivateFiles?: () => boolean }
  ).supportsPrivateFiles?.() === true
    ? "private"
    : "public";

/** The staff-only URL a private file is shown from in the AdminCP. */
export const contentPrivateAdminFileUrl = (fileId: number): string =>
  `${CONFIG.api.origin.replace(/\/$/, "")}/api/@vitnode/core/admin/files/${fileId}/download?inline=true`;
