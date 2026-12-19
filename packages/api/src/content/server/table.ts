import type {
  AnyPgColumnBuilder,
  PgColumn,
  PgTable,
} from "drizzle-orm/pg-core";

import { getColumnTable, getTableName } from "drizzle-orm";
import {
  camelCase,
  getTableConfig,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { ContentIdStrategy } from "../ids";
import type {
  AnyContentTypeDefinition,
  ContentFieldMap,
  ResolvedContentIndex,
} from "../types";
import type { ColumnReferenceThunk } from "./column-builders";
import type {
  ContentColumnName,
  ContentReferences,
  ContentTableFor,
} from "./types";

import { core_content_containers } from "../../database/content-containers";
import { core_files } from "../../database/files";
import { core_users } from "../../database/users";
import {
  CONTENT_CLOSE_FIELDS,
  CONTENT_EDITORIAL_FIELDS,
  CONTENT_PUBLICATION_FIELDS,
  CONTENT_THREAD_FIELDS,
  CONTENT_TRASH_FIELDS,
  CONTENT_VISIBILITY_FIELDS,
} from "../const";
import { ContentEngineError } from "../errors";
import { contentIdSqlType } from "../ids";
import { partitionContentFields } from "../localization";
import { contentStorageColumns } from "../paths";
import {
  buildCloseColumns,
  buildContentColumn,
  buildEditorialColumns,
  buildPublicationColumns,
  buildSystemColumns,
  buildThreadColumns,
  buildTrashColumns,
  buildVisibilityColumns,
} from "./column-builders";

const ACCEPTED_KEY_TYPES: Record<ContentIdStrategy, readonly string[]> = {
  bigint: ["bigint", "bigserial"],
  serial: ["serial", "integer"],
  uuid: ["uuid"],
};

export const assertContentReferenceType = ({
  column,
  contentTypeId,
  name,
  strategy,
}: {
  column: { getSQLType: () => string };
  contentTypeId: string;
  name: string;
  strategy: ContentIdStrategy;
}): void => {
  const actual = column.getSQLType();
  if (ACCEPTED_KEY_TYPES[strategy].includes(actual)) return;

  throw new ContentEngineError(
    `Relation field "${name}" targets a content type with \`idStrategy: "${strategy}"\`, so its foreign key is a \`${contentIdSqlType(strategy)}\` - but the referenced column is a \`${actual}\`. Make the target's \`idStrategy\` and its table agree.`,
    { contentTypeId },
  );
};

export const contentRelationBuildStrategy = (
  owner: { idStrategy: ContentIdStrategy },
  fieldValue: {
    self: boolean;
    target: () => undefined | { idStrategy: ContentIdStrategy };
  },
): ContentIdStrategy => {
  if (fieldValue.self) return owner.idStrategy;

  try {
    return fieldValue.target()?.idStrategy ?? "serial";
  } catch {
    return "serial";
  }
};

const checkedReference = (
  contentTypeId: string,
  name: string,
  expectedTableName: () => string,
  thunk: ColumnReferenceThunk,
  strategy?: () => ContentIdStrategy,
): ColumnReferenceThunk => {
  return () => {
    const column = thunk();
    if (!column) {
      throw new ContentEngineError(
        `\`references.${name}\` resolved to nothing. Rebuild the plugin (\`build:plugins\`), and make sure the target table is exported from its \`src/database\` module.`,
        { contentTypeId },
      );
    }

    const actual = getTableName(getColumnTable(column));
    const expected = expectedTableName();

    if (actual !== expected) {
      throw new ContentEngineError(
        `Relation field "${name}" targets "${expected}", but \`references.${name}\` points at "${actual}". Make both sides agree.`,
        { contentTypeId },
      );
    }

    if (strategy) {
      assertContentReferenceType({
        column,
        contentTypeId,
        name,
        strategy: strategy(),
      });
    }

    return column;
  };
};

const resolveReference = (
  contentTypeId: string,
  name: string,
  fields: ContentFieldMap,
  references: Record<string, ColumnReferenceThunk>,
  builtStrategy?: ContentIdStrategy,
  selfReference?: { tableName: string; thunk: ColumnReferenceThunk },
): ColumnReferenceThunk | undefined => {
  const fieldValue = fields[name];

  if (fieldValue.kind === "user") {
    return checkedReference(
      contentTypeId,
      name,
      () => getTableName(core_users),
      () => core_users.id,
    );
  }
  // Resolved by the engine, exactly like a `user` field: there is one files
  // table in an installation, so asking a plugin to name it in `references`
  // would be a line of boilerplate with one correct value.
  if (fieldValue.kind === "file") {
    return checkedReference(
      contentTypeId,
      name,
      () => getTableName(core_files),
      () => core_files.id,
    );
  }
  if (fieldValue.kind === "container") {
    return checkedReference(
      contentTypeId,
      name,
      () => getTableName(core_content_containers),
      () => core_content_containers.id,
    );
  }
  if (fieldValue.kind !== "relation") return undefined;

  if (fieldValue.self) {
    if (references[name] !== undefined) {
      throw new ContentEngineError(
        `Self-relation "${name}" has an entry in \`references\`. Remove it - the engine resolves a self-relation from the table it is building.`,
        { contentTypeId },
      );
    }
    if (!selfReference) {
      throw new ContentEngineError(
        `Self-relation "${name}" was built without its own table to point at. This is an internal error.`,
        { contentTypeId },
      );
    }

    return checkedReference(
      contentTypeId,
      name,
      () => selfReference.tableName,
      selfReference.thunk,
    );
  }

  const thunk = references[name];
  if (!thunk) {
    throw new ContentEngineError(
      `Relation field "${name}" has no entry in \`references\`. Add \`${name}: () => <target_table>.id\`.`,
      { contentTypeId },
    );
  }

  return checkedReference(
    contentTypeId,
    name,
    () => fieldValue.target().tableName,
    thunk,
    builtStrategy === undefined ? undefined : () => builtStrategy,
  );
};

/**
 * Builds a content type's Drizzle `pgTable` (with RLS enabled): the system
 * columns (`id`, `createdAt`, `updatedAt`), the publication, editorial and
 * visibility columns the definition enables, one column per shared scalar, to-one relation and group leaf
 * (collections live in their own tables), and
 * the definition's indexes. Localized fields live on the translation table
 * instead ({@link createContentTranslationTable}).
 *
 * Usually called for you by `createContentModel`. Every relation except a
 * self-relation needs a `references` thunk to its target's `id` (to-many ones
 * for their junction table); file,
 * user and container fields reference core's tables by themselves.
 *
 * @throws {ContentEngineError} When `definition` is missing (often a
 * half-built plugin `dist` or a circular import), when a relation has no
 * `references` entry, a self-relation has one, or `references` names a field
 * that is not a relation.
 */
export const createContentTable = <
  TDefinition extends AnyContentTypeDefinition,
>(
  definition: TDefinition,
  {
    references = {} as ContentReferences<TDefinition["fields"]>,
  }: {
    references?: ContentReferences<TDefinition["fields"]>;
  } = {},
): ContentTableFor<TDefinition> => {
  // Almost always a half-written `dist`: the plugin's watcher emitted
  // `src/database/*.js` before the `src/content/*.js` it imports, so the
  // definition binding is still empty. A circular import between the two would
  // look the same. Either way, the raw `TypeError` from destructuring is not a
  // useful thing to read at four in the afternoon.
  if ((definition as unknown) === undefined) {
    throw new ContentEngineError(
      "createContentModel was called with no definition. Rebuild the plugin (`build:plugins`); if that does not help, check for a circular import between `src/database` and `src/content`.",
    );
  }

  const { id: contentTypeId, indexes, tableName } = definition;
  // Shared only: a localized field's column lives on the generated translation
  // table, and `createContentTranslationTable` puts it there. Then flattened, so
  // a group contributes its leaf columns and the two collection kinds - which
  // have tables of their own - contribute nothing.
  const fields = contentStorageColumns(
    partitionContentFields(definition.fields).sharedFields,
  );
  const referenceThunks = references as Record<string, ColumnReferenceThunk>;
  // A to-one self-relation's foreign key points at this very table, which does
  // not exist until `pgTable` returns. Drizzle reads the thunk lazily, so it
  // resolves against the finished table.
  const built: { columns?: Record<string, PgColumn> } = {};
  const selfReference = {
    tableName,
    thunk: (() => built.columns?.id) as ColumnReferenceThunk,
  };

  const columns: Record<string, AnyPgColumnBuilder> = {
    ...buildSystemColumns(definition.idStrategy),
    ...(definition.publication.enabled ? buildPublicationColumns() : {}),
    ...(definition.editorial.enabled ? buildEditorialColumns() : {}),
    ...(definition.visibility.enabled
      ? buildVisibilityColumns(() => core_users.id)
      : {}),
    ...(definition.thread.enabled
      ? buildThreadColumns(() => core_users.id)
      : {}),
    ...(definition.close.enabled ? buildCloseColumns(() => core_users.id) : {}),
    ...(definition.trash.enabled ? buildTrashColumns(() => core_users.id) : {}),
  };

  for (const name of Object.keys(fields)) {
    const fieldValue = fields[name];
    const referenceStrategy =
      fieldValue.kind === "relation"
        ? contentRelationBuildStrategy(definition, fieldValue)
        : undefined;
    columns[name] = buildContentColumn({
      contentTypeId,
      fieldValue,
      name,
      reference: resolveReference(
        contentTypeId,
        name,
        fields,
        referenceThunks,
        referenceStrategy,
        selfReference,
      ),
      referenceStrategy,
    });
  }

  // Checked against the *declared* fields rather than the flattened columns: a
  // to-many relation needs a reference thunk for its junction table's foreign
  // key, and it has no column here to be found by.
  const declaredFields = definition.fields;
  const unknownReference = Object.keys(referenceThunks).find(
    name => declaredFields[name]?.kind !== "relation",
  );
  if (unknownReference !== undefined) {
    throw new ContentEngineError(
      `\`references\` has an entry for "${unknownReference}", which is not a relation field.`,
      { contentTypeId },
    );
  }

  // `definition.indexes` is already the complete, deduplicated, named set -
  // declared indexes, field-level uniques, foreign keys and the timestamps that
  // back the default ordering. Nothing is invented here.
  const buildIndexes = (columnMap: Record<string, PgColumn>) =>
    indexes.map((config: ResolvedContentIndex) => {
      const [first, ...rest] = config.on.map(name => columnMap[name]);

      return config.unique
        ? uniqueIndex(config.name).on(first, ...rest)
        : index(config.name).on(first, ...rest);
    });

  // `pgTable` erases the per-key builder types once the column map is assembled
  // in a loop, so the descriptor-derived `ContentTableFor` is re-attached here.
  // It is built from Drizzle's own `BuildColumns`, so `$inferSelect` and
  // `$inferInsert` stay accurate.
  const table = camelCase.table.withRLS(
    tableName,
    () => columns,
    columnMap => buildIndexes(columnMap as unknown as Record<string, PgColumn>),
  );
  built.columns = table as unknown as Record<string, PgColumn>;

  return table as unknown as ContentTableFor<TDefinition>;
};

/**
 * Resolves every foreign-key thunk on a content table now, so a broken
 * reference fails here rather than at the first query.
 * `buildContentAdminModule` calls it for every model it is given.
 */
export const assertContentReferences = (table: PgTable): void => {
  for (const foreignKey of getTableConfig(table).foreignKeys) {
    foreignKey.reference();
  }
};

/**
 * Column name -> Drizzle column for a content table: the system,
 * publication, editorial and visibility columns the definition enables, every
 * shared field, and the non-localized advanced-field leaves (keyed by path).
 */
export const contentTableColumns = <
  TDefinition extends AnyContentTypeDefinition,
>(
  definition: TDefinition,
  table: ContentTableFor<TDefinition>,
): Record<ContentColumnName<TDefinition>, PgColumn> => {
  const source = table as unknown as Record<string, PgColumn>;
  const { sharedFields } = partitionContentFields(definition.fields);
  const names = [
    "id",
    "createdAt",
    "updatedAt",
    ...(definition.publication.enabled ? CONTENT_PUBLICATION_FIELDS : []),
    ...(definition.editorial.enabled ? CONTENT_EDITORIAL_FIELDS : []),
    ...(definition.visibility.enabled
      ? [...CONTENT_VISIBILITY_FIELDS, "hiddenReason"]
      : []),
    ...(definition.thread.enabled ? CONTENT_THREAD_FIELDS : []),
    ...(definition.close.enabled ? CONTENT_CLOSE_FIELDS : []),
    ...(definition.trash.enabled ? CONTENT_TRASH_FIELDS : []),
    ...Object.keys(contentStorageColumns(sharedFields)),
  ];

  return {
    ...Object.fromEntries(names.map(name => [name, source[name]])),
    ...Object.fromEntries(
      definition.advanced.leaves
        .filter(leaf => !leaf.localized)
        .map(leaf => [leaf.path, source[leaf.columnName]]),
    ),
  } as Record<ContentColumnName<TDefinition>, PgColumn>;
};
