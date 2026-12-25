import type { Context } from "hono";

import { and, getColumns, type SQL, sql } from "drizzle-orm";
import { type PgColumn, PgTable } from "drizzle-orm/pg-core";

import type { ContentFieldMap } from "../types";
import type { AnyContentModel } from "./model";

/** The rich-text nodes that hold a stored file. */
export const UPLOAD_NODE_TYPES: ReadonlySet<string> = new Set([
  "attachment",
  "audio",
  "image",
  "video",
]);

export const DELETED_ATTRS = {
  deleted: true,
  fileId: null,
  naturalHeight: null,
  naturalWidth: null,
  src: null,
};

interface FileSource {
  files?: PgColumn[];
  itemId?: PgColumn;
  table: PgTable;
}

/** Record, translations, repeatable rows and, for access checks, file fields. */
export const fileSources = (
  model: AnyContentModel,
  includeFields = false,
): FileSource[] => {
  const files: PgColumn[] = [];
  const sources: FileSource[] = [
    { table: model.table, itemId: getColumns(model.table).id, files },
  ];
  for (const table of [
    model.translationTable,
    ...Object.values(model.advancedTables.repeatables),
  ]) {
    if (table instanceof PgTable)
      sources.push({ table, itemId: getColumns(table).itemId });
  }
  if (includeFields) {
    const columns = model.columns as Record<string, PgColumn>;
    for (const [name, field] of Object.entries(
      model.definition.fields as ContentFieldMap,
    )) {
      if (field.kind !== "file") continue;
      if (!field.multiple) {
        if (columns[name]) files.push(columns[name]);
        continue;
      }
      const table = model.advancedTables.junctions[name] as unknown as
        | PgTable
        | undefined;
      if (table) {
        const { itemId, relatedItemId } = getColumns(table);
        sources.push({ table, itemId, files: [relatedItemId] });
      }
    }
  }
  return sources;
};

export const jsonbColumnsOf = (table: PgTable): PgColumn[] =>
  Object.values(getColumns(table)).filter(
    column => column.getSQLType() === "jsonb",
  );

export const referencesFile = (column: PgColumn, ids: readonly number[]) =>
  sql`jsonb_path_exists(${column}, '$.** ? (@.attrs.fileId == $ids[*])', ${sql.param({ ids })}::jsonb)`;

type FilePatch = (
  fileId: number,
  type: unknown,
) => Record<string, unknown> | undefined;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Each row is a fresh JSONB result. Mutate only matching attributes, without
// allocating another copy of the entire document.
const patchDocument = (value: unknown, patch: FilePatch): void => {
  if (Array.isArray(value)) {
    for (const child of value) patchDocument(child, patch);
  } else if (isRecord(value)) {
    const { attrs, type } = value;
    if (isRecord(attrs) && typeof attrs.fileId === "number") {
      const updates = patch(attrs.fileId, type);
      if (updates) Object.assign(attrs, updates);
    }
    for (const child of Object.values(value)) patchDocument(child, patch);
  }
};

const PAGE_SIZE = 100;

/** Page by stable keys. Updating a row changes its ctid, and deleting
 * references shrinks the result set, so neither ctid nor offset is a cursor. */
export const rewriteFileDocuments = async (
  c: Context,
  sources: FileSource[],
  ids: readonly number[],
  patch: FilePatch,
): Promise<Set<string>> => {
  const db = c.get("db");
  const recordIds = new Set<string>();
  for (const { table, itemId } of sources) {
    const { id, itemId: owner, languageId } = getColumns(table);
    const key = id ? [id] : [owner, languageId];
    // Preserve bigint ids as strings, including in composite translation keys.
    const cursor = sql<
      string[]
    >`jsonb_build_array${key.map(k => sql`${k}::text`)}`;
    for (const column of jsonbColumnsOf(table)) {
      const match = referencesFile(column, ids);
      let after: SQL | undefined;
      let conflicts = 0;
      while (true) {
        const rows = await db
          .select({
            cursor,
            ctid: sql<string>`ctid::text`,
            xmin: sql<string>`xmin::text`,
            document: column,
            recordId: itemId ? sql<string>`${itemId}::text` : sql<null>`null`,
          })
          .from(table)
          .where(and(match, after))
          .orderBy(...key)
          .limit(PAGE_SIZE);
        if (!rows.length) break;
        const changes = rows.map(row => {
          if (row.recordId !== null) recordIds.add(row.recordId);
          patchDocument(row.document, patch);
          return sql`(${row.ctid}::tid, ${row.xmin}::text, ${sql.param(row.document)}::jsonb)`;
        });
        const saved: unknown =
          await db.execute(sql`UPDATE ${table} AS target SET ${sql.identifier(column.name)} = v.document
         FROM (VALUES ${sql.join(changes, sql`, `)}) AS v(version_id,created_by,document)
         WHERE target.ctid = v.version_id AND target.xmin::text = v.created_by RETURNING 1`);
        // Two queued deletions can touch the same document. Read the page
        // again on a version conflict and let the queue retry persistent churn.
        const written = Array.isArray(saved)
          ? saved
          : (saved as { rows: unknown[] }).rows;
        if (written.length !== rows.length) {
          if (++conflicts > 2)
            throw new Error("Editor document changed during file cleanup");
          continue;
        }
        conflicts = 0;
        if (rows.length < PAGE_SIZE) break;
        after = sql`${key} > ${rows[rows.length - 1].cursor}`;
      }
    }
  }
  return recordIds;
};
