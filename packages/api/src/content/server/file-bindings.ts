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
import { contentIdKey } from "../ids";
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
 * Of `fileIds`, those a public field of each record names in the very place
 * they were confirmed for: that field, in that language, right now. For a
 * localized field the translation has to be published as well. Keyed by
 * `contentIdKey`; a record without any is missing.
 *
 * It answers where a file comes from and nothing else. The caller still checks
 * that the reader may open the record and that the file is private.
 */
export const contentConfirmedFilesOf = async (
  c: Context,
  model: AnyContentModel,
  itemIds: readonly ContentId[],
  fileIds: readonly number[],
): Promise<Map<string, Set<number>>> => {
  const confirmed = new Map<string, Set<number>>();
  const definition = contentDefinitionOf(model);
  const table = model.provenanceTables.fileBindings;
  const exposed = new Set(definition.publicApi.fields);
  const fields = (definition.provenance.fileBindings?.fields ?? []).filter(
    name => exposed.has(name),
  );
  if (
    !table ||
    fields.length === 0 ||
    itemIds.length === 0 ||
    fileIds.length === 0
  ) {
    return confirmed;
  }

  const db = c.get("db");
  const bindings = (
    await db
      .select({
        field: table.field,
        fileId: table.fileId,
        itemId: table.itemId,
        languageId: table.languageId,
      })
      .from(table)
      .where(
        and(
          inArray(table.itemId, [...itemIds]),
          inArray(table.fileId, [...fileIds]),
          isNull(table.revokedAt),
          inArray(table.field, fields),
        ),
      )
  ).map(binding => ({ ...binding, key: contentIdKey(binding.itemId) }));
  if (bindings.length === 0) return confirmed;

  const { localizedFields } = partitionContentFields(definition.fields);
  const isLocalized = (name: string) => localizedFields[name] !== undefined;
  /** Confirms the bindings of one stored row whose document still names the file. */
  const confirmNamed = (
    named: typeof bindings,
    row: Record<string, unknown>,
  ): void => {
    for (const { field, fileId, key } of named) {
      if (!richTextUploadFileIdsOf(row[field]).has(fileId)) continue;
      confirmed.set(key, (confirmed.get(key) ?? new Set()).add(fileId));
    }
  };
  const documentColumns = (
    named: typeof bindings,
    columns: Record<string, PgColumn>,
  ) => Object.fromEntries(named.map(({ field }) => [field, columns[field]]));
  const owners = (named: typeof bindings) => [
    ...new Set(named.map(({ itemId }) => itemId)),
  ];

  const shared = bindings.filter(
    ({ field, languageId }) => languageId === null && !isLocalized(field),
  );
  if (shared.length > 0) {
    const columns = model.columns as Record<string, PgColumn>;
    const base: PgTable = model.table;
    const rows: Record<string, unknown>[] = await db
      .select({ ...documentColumns(shared, columns), id: columns.id })
      .from(base)
      .where(inArray(columns.id, owners(shared)));
    for (const row of rows) {
      const key = contentIdKey(row.id as ContentId);
      confirmNamed(
        shared.filter(binding => binding.key === key),
        row,
      );
    }
  }

  const localized = bindings.filter(
    ({ field, languageId }) => languageId !== null && isLocalized(field),
  );
  if (localized.length === 0 || !model.translationTable) return confirmed;

  const columns = model.translationColumns as Record<string, PgColumn>;
  const translations = model.translationTable as PgTable;
  const rows: Record<string, unknown>[] = await db
    .select({
      ...documentColumns(localized, columns),
      itemId: columns.itemId,
      languageId: columns.languageId,
    })
    .from(translations)
    .where(
      and(
        inArray(columns.itemId, owners(localized)),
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
  for (const row of rows) {
    const key = contentIdKey(row.itemId as ContentId);
    confirmNamed(
      localized.filter(
        binding => binding.key === key && binding.languageId === row.languageId,
      ),
      row,
    );
  }

  return confirmed;
};
