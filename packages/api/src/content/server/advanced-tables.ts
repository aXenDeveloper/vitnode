import type {
  AnyPgColumnBuilder,
  PgColumn,
  PgTable,
} from "drizzle-orm/pg-core";

import {
  camelCase,
  index,
  integer,
  primaryKey,
  serial,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { ContentIdStrategy } from "../ids";
import type {
  AnyContentTypeDefinition,
  ContentFieldMap,
  ContentOnDelete,
} from "../types";
import type { ColumnReferenceThunk } from "./column-builders";
import type {
  ContentAdvancedTables,
  ContentJunctionTable,
  ContentReferences,
  ContentRepeatableChildTable,
} from "./types";

import { core_files } from "../../database/files";
import { core_users } from "../../database/users";
import { ContentEngineError } from "../errors";
import {
  asContentReferenceCollection,
  contentInnerFields,
  contentStorageColumns,
} from "../paths";
import { buildContentColumn, buildIdForeignKey } from "./column-builders";
import {
  assertContentReferenceType,
  contentRelationBuildStrategy,
} from "./table";

export const createContentJunctionTable = ({
  contentTypeId,
  field,
  itemReference,
  itemStrategy,
  onDelete,
  positionIndexName,
  primaryKeyName,
  relatedIndexName,
  relatedReference,
  relatedStrategy,
  tableName,
}: {
  contentTypeId: string;
  field: string;
  itemReference: ColumnReferenceThunk;
  itemStrategy: ContentIdStrategy;
  onDelete: ContentOnDelete;
  positionIndexName: string;
  primaryKeyName: string;
  relatedIndexName: string;
  relatedReference: ColumnReferenceThunk;
  relatedStrategy: ContentIdStrategy;
  tableName: string;
}): ContentJunctionTable<ContentIdStrategy, ContentIdStrategy> => {
  if (onDelete === "set null") {
    throw new ContentEngineError(
      `Relation field "${field}" cannot be \`onDelete: "set null"\`: a junction row has no nullable column to set.`,
      { contentTypeId },
    );
  }

  const columns: Record<string, AnyPgColumnBuilder> = {
    itemId: buildIdForeignKey(itemStrategy)
      .notNull()
      .references(itemReference, { onDelete: "cascade", onUpdate: "cascade" }),
    relatedItemId: buildIdForeignKey(relatedStrategy)
      .notNull()
      .references(relatedReference, { onDelete, onUpdate: "cascade" }),
    position: integer().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  };

  return camelCase.table.withRLS(
    tableName,
    () => columns,
    table => {
      const columnMap = table as unknown as Record<string, PgColumn>;

      return [
        // The identity of a reference *is* the pair, so a surrogate key would
        // make "one row per target" a constraint somebody could forget to add.
        primaryKey({
          columns: [columnMap.itemId, columnMap.relatedItemId],
          name: primaryKeyName,
        }),
        uniqueIndex(positionIndexName).on(columnMap.itemId, columnMap.position),
        // The primary key serves `(itemId, ...)`; only the reverse direction,
        // which an `ON DELETE RESTRICT` check on the target uses, needs an
        // index.
        index(relatedIndexName).on(columnMap.relatedItemId),
      ];
    },
  ) as unknown as ContentJunctionTable<ContentIdStrategy, ContentIdStrategy>;
};

export const createContentRepeatableTable = ({
  contentTypeId,
  fields,
  contentReference = false,
  itemReference,
  itemStrategy,
  positionIndexName,
  tableName,
}: {
  contentTypeId: string;
  fields: ContentFieldMap;
  contentReference?: boolean;
  itemReference: ColumnReferenceThunk;
  itemStrategy: ContentIdStrategy;
  positionIndexName: string;
  tableName: string;
}): ContentRepeatableChildTable<unknown, ContentIdStrategy> => {
  const columns: Record<string, AnyPgColumnBuilder> = {
    id: serial().primaryKey(),
    itemId: buildIdForeignKey(itemStrategy)
      .notNull()
      .references(itemReference, { onDelete: "cascade", onUpdate: "cascade" }),
    position: integer().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  };

  for (const [name, fieldValue] of Object.entries(fields)) {
    columns[name] = buildContentColumn({ contentTypeId, fieldValue, name });
  }

  return camelCase.table.withRLS(
    tableName,
    () => columns,
    table => {
      const columnMap = table as unknown as Record<string, PgColumn>;

      return [
        uniqueIndex(positionIndexName).on(columnMap.itemId, columnMap.position),
        ...(contentReference
          ? [
              index().on(
                columnMap.targetType,
                columnMap.targetKey,
                columnMap.itemId,
              ),
            ]
          : []),
      ];
    },
  ) as unknown as ContentRepeatableChildTable<unknown, ContentIdStrategy>;
};

export const createContentAdvancedTables = <
  TDefinition extends AnyContentTypeDefinition,
>(
  definition: TDefinition,
  {
    references = {} as ContentReferences<TDefinition["fields"]>,
    table,
  }: {
    references?: ContentReferences<TDefinition["fields"]>;
    table: PgTable;
  },
): ContentAdvancedTables => {
  const { advanced, fields, id: contentTypeId } = definition;
  const baseColumns = table as unknown as Record<string, PgColumn>;
  const referenceThunks = references as Record<string, ColumnReferenceThunk>;
  const itemReference: ColumnReferenceThunk = () => baseColumns.id;

  const junctions: ContentAdvancedTables["junctions"] = {};
  for (const entry of advanced.junctions) {
    const fieldValue = asContentReferenceCollection(fields[entry.field]);
    if (!fieldValue) continue;

    // The engine owns the target of a file (`core_files`) and a user
    // (`core_users`) collection. A self-relation resolves from the table being
    // built: requiring it in `references` would mean `() =>
    // thisContent.table.id` inside the model's own initializer, which widens
    // the model to `any`. Everything else is named in `references`.
    const relatedReference: ColumnReferenceThunk | undefined =
      fieldValue.kind === "file"
        ? () => core_files.id
        : fieldValue.kind === "user"
          ? () => core_users.id
          : fieldValue.self
            ? itemReference
            : referenceThunks[entry.field];
    if (!relatedReference) {
      throw new ContentEngineError(
        `To-many relation "${entry.field}" has no entry in \`references\`. Add \`${entry.field}: () => <target_table>.id\` - the junction table's foreign key needs a target just as much as a column would.`,
        { contentTypeId },
      );
    }

    const relatedStrategy =
      fieldValue.kind === "relation"
        ? contentRelationBuildStrategy(definition, fieldValue)
        : "serial";
    const checkedRelatedReference: ColumnReferenceThunk =
      fieldValue.kind === "relation" && !fieldValue.self
        ? () => {
            const column = relatedReference();
            assertContentReferenceType({
              column,
              contentTypeId,
              name: entry.field,
              strategy: relatedStrategy,
            });

            return column;
          }
        : relatedReference;

    junctions[entry.field] = createContentJunctionTable({
      contentTypeId,
      field: entry.field,
      itemReference,
      itemStrategy: definition.idStrategy,
      // A gallery entry is always `restrict`: `cascade` would silently drop an
      // image from a published gallery when its file is deleted, and there is
      // nothing for `set null` to null. It is what lets
      // `StorageModel.deleteFile` answer 409.
      onDelete: fieldValue.kind === "file" ? "restrict" : fieldValue.onDelete,
      positionIndexName: entry.positionIndexName,
      primaryKeyName: entry.primaryKeyName,
      relatedIndexName: entry.relatedIndexName,
      relatedReference: checkedRelatedReference,
      relatedStrategy,
      tableName: entry.tableName,
    });
  }

  const repeatables: ContentAdvancedTables["repeatables"] = {};
  for (const entry of advanced.repeatables) {
    const definitionField = fields[entry.field];
    repeatables[entry.field] = createContentRepeatableTable({
      contentReference:
        definitionField.kind === "repeatable" &&
        definitionField.contentReference,
      contentTypeId,
      // A no-op today, as a repeatable's leaves are scalars; it makes a future
      // nested leaf a compile error rather than a column that never appears.
      fields: contentStorageColumns(contentInnerFields(fields[entry.field])),
      itemReference,
      itemStrategy: definition.idStrategy,
      positionIndexName: entry.positionIndexName,
      tableName: entry.tableName,
    });
  }

  return { junctions, repeatables };
};

/** Column name -> Drizzle column on one generated collection table. */
export const contentCollectionTableColumns = (
  table:
    | ContentJunctionTable<ContentIdStrategy, ContentIdStrategy>
    | ContentRepeatableChildTable<unknown, ContentIdStrategy>,
): Record<string, PgColumn> => table as unknown as Record<string, PgColumn>;
