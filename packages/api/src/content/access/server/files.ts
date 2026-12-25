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
  fileSources,
  jsonbColumnsOf,
  referencesFile,
} from "../../server/file-documents";
import { contentDefinitionOf, findContentModel } from "../../server/model";
import {
  contentTranslationPublicationColumns,
  publishedCondition,
} from "../../server/publication";
import { CONTENT_ACCESS_OPEN_FLAGS } from "../policy";
import { contentRecordAccessFlags } from "./decide";
import { contentAccessSourceOf } from "./source";

const UPLOAD_NODE_TYPES: ReadonlySet<string> = new Set([
  "attachment",
  "audio",
  "image",
  "video",
]);

/** Shown in place, so they follow `read` rather than the download right. */
const INLINE_MEDIA_NODE_TYPES: ReadonlySet<string> = new Set([
  "image",
  "video",
]);

interface FileFacts {
  isImage: boolean;
  /** The ThumbHash recorded at upload, for a blurred preview. */
  placeholder: null | string;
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

/** Every `attrs.fileId` a rich-text document names. */
const richTextFileIds = (value: unknown, into: Set<number>): void => {
  if (Array.isArray(value)) {
    for (const item of value) richTextFileIds(item, into);

    return;
  }
  if (!isRecord(value)) return;
  if (
    typeof value.type === "string" &&
    UPLOAD_NODE_TYPES.has(value.type) &&
    isRecord(value.attrs)
  ) {
    const id = positiveId(value.attrs.fileId);
    if (id !== null) into.add(id);
  }
  if (Array.isArray(value.content)) richTextFileIds(value.content, into);
};

/** The files a document's upload nodes name - what the download route can serve. */
export const richTextUploadFileIdsOf = (value: unknown): Set<number> => {
  const into = new Set<number>();
  richTextFileIds(value, into);

  return into;
};

const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [value];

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
      metadata: core_files.metadata,
      mimeType: core_files.mimeType,
      visibility: core_files.visibility,
    })
    .from(core_files)
    .where(inArray(core_files.id, [...ids]));

  return new Map(
    rows.map(row => {
      const isImage = row.mimeType?.startsWith("image/") === true;

      return [
        row.id,
        {
          isImage,
          placeholder: isImage ? storedImagePlaceholderOf(row.metadata) : null,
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
 * who can read the record sees them, and can save what they see. A
 * rich-text image also gets the `variants` (smaller public copies, for
 * `srcset`) and `placeholder` (a ThumbHash) its upload recorded; whatever
 * the stored document said for those two is dropped.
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

  const ids = new Set<number>();
  for (const row of rows) {
    for (const name of fileFields) {
      const value = row[name];
      for (const item of Array.isArray(value) ? value : [value]) {
        const id = positiveId(isRecord(item) ? item.id : item);
        if (id !== null) ids.add(id);
      }
    }
    for (const name of richFields) richTextFileIds(row[name], ids);
  }
  if (ids.size === 0) return rows;

  const facts = await readFileFacts(c, [...ids]);
  const itemIds = rows.map(row =>
    parseContentId(definition.idStrategy, row.id),
  );
  const flags: Map<string, ContentAccessFlags> = contentAccessSourceOf(
    c,
    registered.model,
  )
    ? await contentRecordAccessFlags(
        c,
        registered.model,
        itemIds.filter(id => id !== null),
      )
    : new Map();

  return rows.map((row, index) => {
    const itemId = itemIds[index];
    const rowFlags =
      itemId === null
        ? CONTENT_ACCESS_OPEN_FLAGS
        : (flags.get(contentIdKey(itemId)) ?? CONTENT_ACCESS_OPEN_FLAGS);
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
      const fact = id === null ? undefined : facts.get(id);
      if (!fact || id === null) return descriptor;

      if (!fact.isImage && !rowFlags.canDownloadAttachments) {
        return {
          id,
          mimeType: null,
          name: "",
          restricted: true,
          size: 0,
          url: "",
        } satisfies ContentFileDescriptor;
      }

      return fact.visibility === "private"
        ? { ...descriptor, url: urlOf(id) }
        : descriptor;
    };

    const fixNode = (node: unknown): unknown => {
      if (Array.isArray(node)) return node.map(fixNode);
      if (!isRecord(node)) return node;

      const next: Record<string, unknown> = { ...node };
      if (Array.isArray(node.content)) next.content = node.content.map(fixNode);

      if (
        typeof node.type !== "string" ||
        !UPLOAD_NODE_TYPES.has(node.type) ||
        !isRecord(node.attrs)
      ) {
        return next;
      }
      const id = positiveId(node.attrs.fileId);
      const fact = id === null ? undefined : facts.get(id);
      let attrs: Record<string, unknown> = node.attrs;
      if (node.type === "image") {
        // Only the file record vouches for these: an author cannot point
        // `srcset` somewhere else through the stored document.
        const {
          placeholder: _placeholder,
          variants: _variants,
          ...stored
        } = node.attrs;
        attrs = {
          ...stored,
          ...(fact?.placeholder ? { placeholder: fact.placeholder } : {}),
          ...(fact && fact.variants.length > 0
            ? { variants: fact.variants }
            : {}),
        };
        next.attrs = attrs;
      }
      if (!fact || id === null) return next;

      if (
        !INLINE_MEDIA_NODE_TYPES.has(node.type) &&
        !rowFlags.canDownloadAttachments
      ) {
        next.attrs = {
          fileId: null,
          mimeType: null,
          name: null,
          restricted: true,
          size: null,
          src: null,
        };
        next.type = "attachment";

        return next;
      }
      if (fact.visibility === "private") {
        next.attrs = { ...attrs, src: urlOf(id) };
      }

      return next;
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

/**
 * Whether `fileId` belongs to the record: one of its file fields holds it, or
 * one of its rich-text documents (any language, any repeatable row) names it.
 * A file id a client sends never proves anything on its own.
 *
 * With `published`, a language that isn't published doesn't count.
 */
export const contentRecordHasFile = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
  fileId: number,
  { published = false }: { published?: boolean } = {},
): Promise<boolean> => {
  const db = c.get("db");
  for (const { table, itemId: owner, files } of fileSources(model, true)) {
    if (!owner) continue;
    const matches = or(
      ...(files ?? []).map(column => eq(column, fileId)),
      ...jsonbColumnsOf(table).map(column => referencesFile(column, [fileId])),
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
