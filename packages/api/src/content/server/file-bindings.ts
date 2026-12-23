import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type { ContentDatabase } from "./service";
import type { ContentFileBindingTable } from "./types";

import { richTextUploadFileIdsOf } from "../access/server/files";
import { ContentEngineError } from "../errors";
import { partitionContentFields } from "../localization";
import { contentDefinitionOf } from "./model";
import {
  contentTranslationPublicationColumns,
  publishedCondition,
} from "./publication";

type BindingTable = ContentFileBindingTable<
  AnyContentTypeDefinition["idStrategy"]
>;

/**
 * Builds the step that withdraws a confirmation once its field stops naming the
 * file. Every write path that can change a document runs it in the write's own
 * transaction, on the row it just stored.
 *
 * The withdrawal is remembered like an explicit one, so restoring an older
 * revision or pasting the file back doesn't confirm it again. A draft or a
 * proposal lives elsewhere and never gets here before it is saved.
 *
 * @throws {ContentEngineError} When the definition has bindings but the service
 * was built without their table.
 */
export const createContentFileBindingRevocation = (
  definition: AnyContentTypeDefinition,
  table: BindingTable | null | undefined,
) => {
  const fields = definition.provenance.fileBindings?.fields ?? [];
  if (fields.length === 0) {
    return async (): Promise<void> => await Promise.resolve();
  }
  if (!table) {
    throw new ContentEngineError(
      "This content type has a field with `attachmentBindings: true`, so its services need the file bindings table. Use the model's service factories.",
      { contentTypeId: definition.id },
    );
  }

  return async (
    tx: ContentDatabase,
    itemId: ContentId,
    {
      changed,
      languageId = null,
      row,
    }: {
      changed: readonly string[];
      /** The translation that was written, or nothing for the record itself. */
      languageId?: null | number;
      row: Record<string, unknown>;
    },
  ): Promise<void> => {
    const edited = new Set(changed);
    for (const field of fields) {
      if (!edited.has(field)) continue;

      const named = [...richTextUploadFileIdsOf(row[field])];
      // One transaction, one connection: its statements run in turn anyway.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await tx
        .update(table)
        .set({ revision: sql`${table.revision} + 1`, revokedAt: new Date() })
        .where(
          and(
            eq(table.itemId, itemId),
            eq(table.field, field),
            languageId === null
              ? isNull(table.languageId)
              : eq(table.languageId, languageId),
            isNull(table.revokedAt),
            named.length > 0 ? notInArray(table.fileId, named) : undefined,
          ),
        );
    }
  };
};

/**
 * Whether a public field of the record names `fileId` in the very place it was
 * confirmed for: that field, in that language, right now. For a localized
 * field the translation has to be published as well.
 *
 * It answers where the file comes from and nothing else. The caller still
 * checks that the reader may open the record and that the file is private.
 */
export const contentRecordHasConfirmedFile = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
  fileId: number,
): Promise<boolean> => {
  const definition = contentDefinitionOf(model);
  const table = model.provenanceTables.fileBindings;
  const exposed = new Set(definition.publicApi.fields);
  const fields = (definition.provenance.fileBindings?.fields ?? []).filter(
    name => exposed.has(name),
  );
  if (!table || fields.length === 0) return false;

  const db = c.get("db");
  const bindings = await db
    .select({ field: table.field, languageId: table.languageId })
    .from(table)
    .where(
      and(
        eq(table.itemId, itemId),
        eq(table.fileId, fileId),
        isNull(table.revokedAt),
        inArray(table.field, fields),
      ),
    );
  if (bindings.length === 0) return false;

  const { localizedFields } = partitionContentFields(definition.fields);
  const isLocalized = (name: string) => localizedFields[name] !== undefined;
  const names = (document: unknown) =>
    richTextUploadFileIdsOf(document).has(fileId);

  const shared = [
    ...new Set(
      bindings.flatMap(({ field, languageId }) =>
        languageId === null && !isLocalized(field) ? [field] : [],
      ),
    ),
  ];
  if (shared.length > 0) {
    const columns = model.columns as Record<string, PgColumn>;
    const base: PgTable = model.table;
    const [row] = await db
      .select(Object.fromEntries(shared.map(name => [name, columns[name]])))
      .from(base)
      .where(eq(columns.id, itemId))
      .limit(1);
    if (row && shared.some(name => names(row[name]))) return true;
  }

  const localized = bindings.flatMap(({ field, languageId }) =>
    languageId !== null && isLocalized(field) ? [{ field, languageId }] : [],
  );
  if (localized.length === 0 || !model.translationTable) return false;

  const columns = model.translationColumns as Record<string, PgColumn>;
  const translations = model.translationTable as PgTable;
  const rows = await db
    .select({
      languageId: columns.languageId,
      ...Object.fromEntries(
        localized.map(({ field }) => [field, columns[field]]),
      ),
    })
    .from(translations)
    .where(
      and(
        eq(columns.itemId, itemId),
        inArray(
          columns.languageId,
          localized.map(({ languageId }) => languageId),
        ),
        definition.publication.enabled
          ? publishedCondition(
              contentTranslationPublicationColumns(definition, columns),
            )
          : undefined,
      ),
    );

  return rows.some(row =>
    localized.some(
      ({ field, languageId }) =>
        row.languageId === languageId &&
        names((row as Record<string, unknown>)[field]),
    ),
  );
};
