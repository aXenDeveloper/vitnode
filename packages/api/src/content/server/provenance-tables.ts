import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";
import {
  camelCase,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  serial,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import type { ContentIdStrategy } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ColumnReferenceThunk } from "./column-builders";
import type {
  ContentAttributionTable,
  ContentFileBindingTable,
  ContentProvenanceTables,
} from "./types";

import { core_files } from "../../database/files";
import {
  CONTENT_ATTRIBUTION_NAME_MAX_LENGTH,
  CONTENT_ATTRIBUTION_STATES,
} from "../const";
import { shortenIdentifier } from "../indexes";
import { buildIdForeignKey } from "./column-builders";

const FIELD_NAME_LENGTH = 100;

const timestamps = () => ({
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

const createAttributionTable = (
  { primaryKeyName, tableName }: { primaryKeyName: string; tableName: string },
  strategy: ContentIdStrategy,
  itemReference: ColumnReferenceThunk,
): ContentAttributionTable<ContentIdStrategy> =>
  camelCase.table.withRLS(
    tableName,
    () => ({
      itemId: buildIdForeignKey(strategy).notNull().references(itemReference, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
      field: varchar({ length: FIELD_NAME_LENGTH }).notNull(),
      state: varchar({
        enum: CONTENT_ATTRIBUTION_STATES,
        length: 16,
      }).notNull(),
      name: varchar({ length: CONTENT_ATTRIBUTION_NAME_MAX_LENGTH }),
      revision: integer().notNull().default(1),
      /** Set once and never cleared: no name may be stored here again. */
      anonymizedAt: timestamp(),
      ...timestamps(),
    }),
    t => [
      // Also serves a page of records (`itemId IN (...)`) and the cascade.
      primaryKey({ columns: [t.itemId, t.field], name: primaryKeyName }),
      // Anonymizing has to erase the name, not only hide it.
      check(
        shortenIdentifier(`${tableName}_name_check`),
        sql`(${t.state} = 'guest') = (${t.name} IS NOT NULL)`,
      ),
      check(
        shortenIdentifier(`${tableName}_anonymized_check`),
        sql`CASE WHEN ${t.anonymizedAt} IS NULL THEN ${t.state} <> 'anonymous' ELSE ${t.state} IN ('anonymous', 'withdrawn') END`,
      ),
    ],
  );

const createFileBindingTable = (
  config: NonNullable<AnyContentTypeDefinition["provenance"]["fileBindings"]>,
  strategy: ContentIdStrategy,
  itemReference: ColumnReferenceThunk,
  translationTable: null | PgTable,
): ContentFileBindingTable<ContentIdStrategy> =>
  camelCase.table.withRLS(
    config.tableName,
    () => ({
      id: serial().primaryKey(),
      itemId: buildIdForeignKey(strategy).notNull().references(itemReference, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
      field: varchar({ length: FIELD_NAME_LENGTH }).notNull(),
      /** `NULL` for a shared field. */
      languageId: integer(),
      fileId: integer()
        .notNull()
        .references(() => core_files.id, {
          onDelete: "cascade",
          onUpdate: "cascade",
        }),
      revision: integer().notNull().default(1),
      revokedAt: timestamp(),
      ...timestamps(),
    }),
    t => {
      const translation = translationTable as null | Record<string, PgColumn>;

      return [
        // Two partial keys, because Postgres treats every `NULL` as distinct.
        uniqueIndex(config.sharedKeyName)
          .on(t.itemId, t.field, t.fileId)
          .where(sql`"languageId" IS NULL`),
        uniqueIndex(config.localeKeyName)
          .on(t.itemId, t.languageId, t.field, t.fileId)
          .where(sql`"languageId" IS NOT NULL`),
        // Neither partial key can serve a lookup that names no language.
        index(config.itemIndexName).on(t.itemId),
        index(config.fileIndexName).on(t.fileId),
        // A deleted translation takes its bindings, so one written later in the
        // same language starts without them. A `NULL` language isn't checked.
        ...(translation
          ? [
              foreignKey({
                columns: [t.itemId, t.languageId],
                foreignColumns: [translation.itemId, translation.languageId],
                name: config.translationForeignKeyName,
              })
                .onDelete("cascade")
                .onUpdate("cascade"),
            ]
          : []),
      ];
    },
  );

/**
 * Builds the side tables of `historicalAttribution` and `attachmentBindings`.
 *
 * One pair per content type rather than one shared table, because a shared one
 * can only hold the record's id as text: Postgres deletes the replies of a
 * deleted topic by itself, their metadata would stay behind, and a later record
 * that got the same id would inherit it. A foreign key rules that out.
 */
export const createContentProvenanceTables = (
  definition: AnyContentTypeDefinition,
  {
    table,
    translationTable,
  }: { table: PgTable; translationTable: null | PgTable },
): ContentProvenanceTables => {
  const { idStrategy, provenance } = definition;
  const itemReference: ColumnReferenceThunk = () =>
    (table as unknown as Record<string, PgColumn>).id;

  return {
    attributions: provenance.attributions
      ? createAttributionTable(
          provenance.attributions,
          idStrategy,
          itemReference,
        )
      : null,
    fileBindings: provenance.fileBindings
      ? createFileBindingTable(
          provenance.fileBindings,
          idStrategy,
          itemReference,
          translationTable,
        )
      : null,
  };
};
