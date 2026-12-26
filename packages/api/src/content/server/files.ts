import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, or, sql } from "drizzle-orm";
import { ZodError } from "zod";

import type { StorageFileUploadResult } from "../../models/storage";
import type {
  ContentFileConstraints,
  ContentFileDescriptor,
  ContentFileFieldValue,
  ContentFileRejection,
} from "../files";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition, ContentFileField } from "../types";
import type { ContentDatabase } from "./service";

import { core_files, core_files_alt } from "../../database/files";
import { parseImageDimensions } from "../../lib/api/upload";
import { checkStaffPermission } from "../../lib/check-staff-permission";
import { coreStaffPermissions } from "../../lib/core-staff-permissions";
import { restrictedMediaIds } from "../../lib/media-eligibility";
import {
  contentPrivateAdminFileUrl,
  protectContentPublicRowFiles,
  richTextFileIdsOf,
} from "../access/server/files";
import { CONTENT_FILE_CODES } from "../const";
import { ContentInputError } from "../errors";
import { contentFileConstraints, validateContentFile } from "../files";
import { partitionContentFields } from "../localization";
import { resolveContentActor } from "./actor";
import { fileSources, jsonbColumnsOf, referencesFile } from "./file-documents";
import { findContentModel } from "./model";

export const contentFileFields = (
  definition: AnyContentTypeDefinition,
): Record<string, ContentFileField> => {
  const { collectionFields, sharedFields } = partitionContentFields(
    definition.fields,
  );
  const files: Record<string, ContentFileField> = {};

  for (const [name, fieldValue] of [
    ...Object.entries(sharedFields),
    ...Object.entries(collectionFields),
  ]) {
    if (fieldValue.kind === "file") files[name] = fieldValue;
  }

  return files;
};

export const contentFileCollectionFields = (
  definition: AnyContentTypeDefinition,
): Record<string, ContentFileField> =>
  Object.fromEntries(
    Object.entries(contentFileFields(definition)).filter(
      ([, fieldValue]) => fieldValue.multiple,
    ),
  );

/** The columns a descriptor is built from. Never `key`, and never `metadata`. */
const fileSelection = {
  alts: sql<null | Record<string, string>>`(
    SELECT jsonb_object_agg(${core_files_alt.languageCode}, ${core_files_alt.text})
    FROM ${core_files_alt}
    WHERE ${core_files_alt.fileId} = ${core_files.id}
  )`,
  id: core_files.id,
  key: core_files.key,
  metadata: core_files.metadata,
  mimeType: core_files.mimeType,
  name: core_files.name,
  size: core_files.size,
  visibility: core_files.visibility,
};

interface ContentFileRow {
  alts?: null | Record<string, string>;
  id: number;
  key: string;
  metadata: null | Record<string, unknown>;
  mimeType: null | string;
  name: string;
  size: number;
  visibility?: "private" | "public";
}

interface ContentFileOriginRow extends ContentFileRow {
  mediaTrashedAt?: Date | null;
  mediaVersionOf?: number | null;
  userId?: null | number;
}

const toDescriptor = (
  row: ContentFileRow,
  url: (row: ContentFileRow) => string,
): ContentFileDescriptor => {
  const dimensions = parseImageDimensions(row.metadata);

  return {
    id: row.id,
    mimeType: row.mimeType,
    name: row.name,
    size: row.size,
    url: url(row),
    ...(row.alts && row.mimeType?.startsWith("image/")
      ? { alts: row.alts }
      : {}),
    ...(dimensions
      ? { height: dimensions.height, width: dimensions.width }
      : {}),
  };
};

const readContentFileRows = async (
  c: Context,
  ids: readonly number[],
  tx?: ContentDatabase,
): Promise<ContentFileOriginRow[]> => {
  const unique = [...new Set(ids.filter(id => Number.isInteger(id) && id > 0))];
  if (unique.length === 0) return [];

  return await (tx ?? c.get("db"))
    .select({
      ...fileSelection,
      userId: core_files.userId,
      mediaTrashedAt: core_files.mediaTrashedAt,
      mediaVersionOf: core_files.mediaVersionOf,
    })
    .from(core_files)
    .where(inArray(core_files.id, unique));
};

const descriptorsByIdOf = (
  c: Context,
  rows: readonly ContentFileRow[],
): Map<number, ContentFileDescriptor> => {
  const hasAdapter = !!c.get("core").storage?.adapter;
  const storage = c.get("storage");
  // A private file has only the AdminCP's own staff download route here; public
  // reads swap it for the content type's authorized route.
  const url = (row: ContentFileRow): string => {
    if (!hasAdapter) return "";
    if (row.visibility === "private") return contentPrivateAdminFileUrl(row.id);

    return storage.getUrl(row.key);
  };

  return new Map(rows.map(row => [row.id, toDescriptor(row, url)]));
};

export const resolveContentFileDescriptors = async (
  c: Context,
  ids: readonly number[],
  tx?: ContentDatabase,
): Promise<Map<number, ContentFileDescriptor>> =>
  descriptorsByIdOf(c, await readContentFileRows(c, ids, tx));

/** One positive integer, or `null` - the only thing a file reference can be. */
const asFileId = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

const fileIdsOfValue = (value: unknown): number[] => {
  if (Array.isArray(value)) {
    return value.map(asFileId).filter((id): id is number => id !== null);
  }

  const id = asFileId(value);

  return id === null ? [] : [id];
};

/** The file ids one set of values actually names, ignoring absent and null. */
const fileIdsOf = (
  names: readonly string[],
  values: Record<string, unknown>,
): number[] => names.flatMap(name => fileIdsOfValue(values[name]));

const descriptorsOf = (
  byId: Map<number, ContentFileDescriptor>,
  value: unknown,
): ContentFileDescriptor[] =>
  fileIdsOfValue(value)
    .map(id => byId.get(id))
    .filter((file): file is ContentFileDescriptor => file !== undefined);

export const withContentRowFiles = async <TRow extends object>(
  c: Context,
  definition: AnyContentTypeDefinition,
  rows: readonly TRow[],
): Promise<(TRow & { files: Record<string, ContentFileFieldValue> })[]> => {
  const fields = contentFileFields(definition);
  const names = Object.keys(fields);
  if (names.length === 0) {
    return rows.map(row => ({ ...row, files: {} }));
  }

  const byId = await resolveContentFileDescriptors(
    c,
    rows.flatMap(row => fileIdsOf(names, row as Record<string, unknown>)),
  );

  return rows.map(row => {
    const values = row as Record<string, unknown>;

    return {
      ...row,
      files: Object.fromEntries(
        names.flatMap((name): [string, ContentFileFieldValue][] => {
          if (fields[name].multiple) {
            const ids = values[name];
            // Not loaded: say nothing rather than say "empty".
            if (!Array.isArray(ids)) return [];

            return [[name, descriptorsOf(byId, ids)]];
          }

          const id = asFileId(values[name]);

          return [[name, id === null ? null : (byId.get(id) ?? null)]];
        }),
      ),
    };
  });
};

/**
 * The public rows with every file field turned into descriptors, then
 * adjusted for the reader: private files point at the authorized download
 * route, and attachments the reader may not download are stripped - in
 * rich-text documents too.
 */
export const resolveContentPublicRowFiles = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> =>
  await protectContentPublicRowFiles(
    c,
    definition,
    await describeContentPublicRowFiles(c, definition, rows),
  );

const describeContentPublicRowFiles = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> => {
  if (!definition.publicApi.enabled || rows.length === 0) return rows;

  const files = contentFileFields(definition);
  const names = definition.publicApi.fields.filter(
    name => files[name] !== undefined,
  );
  if (names.length === 0) return rows;

  const byId = await resolveContentFileDescriptors(
    c,
    rows.flatMap(row => fileIdsOf(names, row)),
  );

  return rows.map(row => ({
    ...row,
    ...Object.fromEntries(
      names.map(name => {
        if (files[name].multiple) {
          return [name, descriptorsOf(byId, row[name])];
        }

        const id = asFileId(row[name]);

        return [name, id === null ? null : (byId.get(id) ?? null)];
      }),
    ),
  }));
};

type ContentValues = Record<string, unknown>;

export interface ContentFileReferenceOptions {
  /**
   * Values whose files the write may keep: the record as it is now, or the
   * revision or the record it copies.
   */
  existing?: () => Promise<ContentValues | readonly ContentValues[]>;
  /**
   * The record being written. A document may keep a file that any language or
   * repeatable row of that record already names.
   */
  itemId?: ContentId;
}

export const CONTENT_HELD_FILES: unique symbol = Symbol(
  "vitnode.content.heldFiles",
);

export interface ContentHeldFilesOptions {
  /** @internal Set only by a restore and a duplicate: the values they copy. */
  [CONTENT_HELD_FILES]?: ContentFileReferenceOptions["existing"];
}

const isContentFileOriginAllowed = (
  row: Pick<ContentFileOriginRow, "metadata" | "userId">,
  {
    callerId,
    contentTypeId,
    staff,
  }: { callerId: null | number; contentTypeId: string; staff: boolean },
): boolean =>
  callerId === null ||
  row.userId === callerId ||
  (staff && row.metadata?.contentTypeId === contentTypeId);

/** Which of `ids` the stored record names: any language, field or row. */
const recordFileIds = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
  ids: readonly number[],
  tx?: ContentDatabase,
): Promise<number[]> => {
  const model = findContentModel(
    c.get("core")?.contentModels ?? [],
    definition.id,
  )?.model;
  if (!model) return [];

  const held: number[] = [];
  for (const { files = [], itemId: owner, table } of fileSources(model, true)) {
    const documents = jsonbColumnsOf(table);
    const matches = or(
      ...files.map(column => inArray(column, [...ids])),
      ...documents.map(column => referencesFile(column, ids)),
    );
    if (!owner || !matches) continue;

    const selection: Record<string, PgColumn> = Object.fromEntries(
      [...files, ...documents].map((column, index) => [String(index), column]),
    );
    // One transaction, one connection: its statements run in turn anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const rows = await (tx ?? c.get("db"))
      .select(selection)
      .from(table)
      .where(and(eq(owner, itemId), matches));
    for (const value of rows.flatMap(row => Object.values(row))) {
      held.push(...fileIdsOfValue(value), ...richTextFileIdsOf(value));
    }
  }

  return held;
};

const DOCUMENT_FILES_BATCH = 1000;

/**
 * Stops staff from naming someone else's private file in a document: a
 * published document lets its readers download the files it names.
 *
 * Only private files are refused - a public one is open to anyone by its URL -
 * and never one the record already holds, nor any for an admin with "Download
 * files", who can read every stored file anyway. An id without a file is refused
 * the same way: ids are handed out in order, so a document could otherwise name
 * the next private upload before it exists. Member writes have their own, stricter check in the
 * public write service, so a moderator can approve a member's document.
 *
 * @throws {ZodError} Naming the field, so routes answer the same
 * `CONTENT_INVALID_INPUT` as for any other value a field refuses.
 */
const assertContentDocumentFiles = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  values: ContentValues,
  tx: ContentDatabase | undefined,
  { existing, itemId }: ContentFileReferenceOptions,
): Promise<void> => {
  const actor = resolveContentActor(c);
  if (actor.type !== "staff") return;

  const named = new Map<number, string>();
  for (const [field, value] of Object.entries(values)) {
    for (const id of richTextFileIdsOf(value)) {
      if (!named.has(id)) named.set(id, field);
    }
  }
  const ids = [...named.keys()];
  const foreign = new Set<number>();
  const blocked = new Set<number>();
  for (let start = 0; start < ids.length; start += DOCUMENT_FILES_BATCH) {
    const batch = ids.slice(start, start + DOCUMENT_FILES_BATCH);
    // One transaction, one connection: its statements run in turn anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const rows = await (tx ?? c.get("db"))
      .select({
        id: core_files.id,
        metadata: core_files.metadata,
        mediaTrashedAt: core_files.mediaTrashedAt,
        mediaVersionOf: core_files.mediaVersionOf,
        userId: core_files.userId,
        visibility: core_files.visibility,
      })
      .from(core_files)
      .where(inArray(core_files.id, batch));
    for (const id of await restrictedMediaIds(c, rows, definition.id, true))
      blocked.add(id);
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const id of batch) {
      const row = byId.get(id);
      const allowed =
        row !== undefined &&
        (row.visibility !== "private" ||
          isContentFileOriginAllowed(row, {
            callerId: actor.userId,
            contentTypeId: definition.id,
            staff: true,
          }));
      if (!allowed || blocked.has(id)) foreign.add(id);
    }
  }
  if (foreign.size === 0) return;

  for (const id of richTextFileIdsOf(await existing?.())) foreign.delete(id);
  if (foreign.size > 0 && itemId !== undefined) {
    for (const id of await recordFileIds(
      c,
      definition,
      itemId,
      [...foreign],
      tx,
    )) {
      foreign.delete(id);
    }
  }
  if (foreign.size === 0) return;
  if (
    ![...foreign].some(id => blocked.has(id)) &&
    (await checkStaffPermission(c, {
      ...coreStaffPermissions.admin.files.canDownload,
      type: "admin",
    }))
  ) {
    return;
  }

  const fields = new Set([...foreign].map(id => named.get(id) ?? ""));
  throw new ZodError(
    [...fields].map(field => ({
      code: "custom" as const,
      input: undefined,
      message:
        "The document uses a file that doesn't exist or that you can't add to it.",
      path: [field],
    })),
  );
};

/**
 * Refuses files the write may not store: a file field needs an existing file
 * of an allowed origin that fits the field, and a rich-text document written in
 * the AdminCP can't add another person's private file.
 *
 * @throws {ContentFileReferenceError} For a file field.
 * @throws {ZodError} For a file inside a document.
 */
export const assertContentFileReferences = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  values: Record<string, unknown>,
  tx?: ContentDatabase,
  options: ContentFileReferenceOptions = {},
): Promise<void> => {
  await assertContentDocumentFiles(c, definition, values, tx, options);

  const { existing } = options;
  const files = contentFileFields(definition);
  // One entry per (field, id) pair, in payload order: as many as a gallery has
  // entries, none for an absent field.
  const named = Object.keys(files).flatMap(name =>
    (files[name].multiple
      ? Array.isArray(values[name])
        ? fileIdsOfValue(values[name])
        : []
      : fileIdsOfValue(asFileId(values[name]))
    ).map(id => ({ id, name })),
  );
  if (named.length === 0) return;

  const rows = await readContentFileRows(
    c,
    named.map(entry => entry.id),
    tx,
  );
  const actor = resolveContentActor(c);
  const origin = {
    callerId: actor.userId,
    contentTypeId: definition.id,
    staff: actor.type === "staff",
  };
  const blocked =
    actor.type === "system"
      ? new Set<number>()
      : await restrictedMediaIds(c, rows, definition.id, origin.staff);
  const foreign = new Set(
    rows
      .filter(
        row => blocked.has(row.id) || !isContentFileOriginAllowed(row, origin),
      )
      .map(row => row.id),
  );
  if (foreign.size > 0 && existing) {
    const names = Object.keys(files);
    for (const held of [await existing()].flat()) {
      for (const id of fileIdsOf(names, held)) foreign.delete(id);
    }
  }

  const byId = descriptorsByIdOf(
    c,
    rows.filter(row => !foreign.has(row.id)),
  );

  for (const { id, name } of named) {
    const descriptor = byId.get(id);

    if (!descriptor) {
      throw new ContentFileReferenceError({
        code: CONTENT_FILE_CODES.missing,
        contentTypeId: definition.id,
        field: name,
        message: `File ${id} does not exist, so "${name}" cannot point at it.`,
      });
    }

    const rejection = validateContentFile(
      contentFileConstraints(files[name]),
      descriptor,
    );
    if (rejection) {
      throw new ContentFileReferenceError({
        code: rejection.code,
        contentTypeId: definition.id,
        field: name,
        message: `File ${id} cannot be used for "${name}": ${rejection.message}`,
      });
    }
  }
};

/**
 * A file identifier a content write may not store. A `ContentInputError`, so a
 * route that knows nothing about files still answers 400; `code` and `field`
 * say which rule refused which input.
 */
export class ContentFileReferenceError extends ContentInputError {
  constructor({
    code,
    contentTypeId,
    field,
    message,
  }: {
    code: ContentFileRejection["code"];
    contentTypeId: string;
    field: string;
    message: string;
  }) {
    super(message, { contentTypeId });

    this.name = "ContentFileReferenceError";
    this.code = code;
    this.detail = message;
    this.field = field;
  }

  readonly code: ContentFileRejection["code"];
  /**
   * The sentence as it was written, for the response body. `Error.message`
   * carries the `[Content Engine] <contentTypeId>: ` prefix, which is for logs
   * and not for an editor.
   */
  readonly detail: string;
  readonly field: string;
}

/**
 * The `core_files` ids a revision snapshot names, for the revision pin table: a
 * named file has to refuse deletion while the snapshot is retained, although
 * the content row's own foreign key stops protecting it once the field moves
 * on.
 *
 * Every gallery entry is pinned individually, and a file used by two fields of
 * the record is one pin.
 */
export const contentSnapshotFileIds = (
  definition: AnyContentTypeDefinition,
  snapshot: { fields?: Record<string, unknown> },
): number[] => {
  const names = Object.keys(contentFileFields(definition));
  if (names.length === 0) return [];

  return [...new Set(fileIdsOf(names, snapshot.fields ?? {}))];
};

/**
 * The descriptor for a file that was just uploaded, built from what
 * `StorageModel.upload` returns instead of reading the row back. The same
 * allowlisted shape a later read produces.
 */
export const contentFileDescriptorFromUpload = (
  result: StorageFileUploadResult,
): ContentFileDescriptor => ({
  id: result.id,
  mimeType: result.mimeType,
  name: result.name,
  size: result.size,
  // A private upload has no public URL, only the AdminCP's staff-only route.
  url: result.url === "" ? contentPrivateAdminFileUrl(result.id) : result.url,
  ...(result.dimensions
    ? { height: result.dimensions.height, width: result.dimensions.width }
    : {}),
});

/** Constraints of one file field, for a route that has the descriptor. */
export const contentFileFieldConstraints = (
  fieldValue: ContentFileField,
): ContentFileConstraints => contentFileConstraints(fieldValue);
