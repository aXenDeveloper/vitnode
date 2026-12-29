import type {
  PgColumn,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";

import { eq } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import {
  CONTENT_EDITORIAL_FIELDS,
  CONTENT_PUBLICATION_FIELDS,
  CONTENT_SYSTEM_FIELDS,
  CONTENT_THREAD_FIELDS,
  CONTENT_VISIBILITY_FIELDS,
} from "../const";
import { partitionContentFields } from "../localization";
import { contentColumnsToValues, contentStorageColumns } from "../paths";
import { contentFileCollectionFields } from "./files";
import { createSlugNormalizer, hasIdPrefixedSlug } from "./slugs";

/** Both services own the same base columns. Localized and collection values live on other tables. */
export const contentRecordShape = (
  definition: AnyContentTypeDefinition,
  columns: Record<string, PgColumn>,
  table: PgTableWithColumns<TableConfig>,
) => {
  const { collectionFields, sharedFields: fields } = partitionContentFields(
    definition.fields,
  );
  const primaryCursor = columns.id;
  const storageColumns = contentStorageColumns(fields);
  const generatedColumnNames = [
    ...CONTENT_SYSTEM_FIELDS,
    ...(definition.publication.enabled ? CONTENT_PUBLICATION_FIELDS : []),
    ...(definition.editorial.enabled ? CONTENT_EDITORIAL_FIELDS : []),
    ...(definition.visibility.enabled ? CONTENT_VISIBILITY_FIELDS : []),
    // Read with every row, so a write and the admin detail can tell a record
    // in the Recycle Bin from a live one without a second query.
    ...(definition.trash.enabled ? ["trashedAt"] : []),
    // A deleted reply with answers keeps its row; without these it reads as public.
    ...(definition.thread.enabled ? CONTENT_THREAD_FIELDS : []),
  ];
  const ownColumnNames = [
    ...generatedColumnNames,
    ...Object.keys(storageColumns),
  ];
  const selection = Object.fromEntries(
    ownColumnNames.map(name => [name, columns[name]]),
  );
  const ownSelection = () => selection;
  const projectRow = (
    row: Record<string, unknown>,
  ): Record<string, unknown> => {
    const projected: Record<string, unknown> = {};

    for (const name of generatedColumnNames) {
      if (name in row) projected[name] = row[name];
    }

    return { ...projected, ...contentColumnsToValues(fields, row) };
  };

  const readOne = async (
    id: ContentId,
    database: ContentDatabase,
    { forUpdate = false }: { forUpdate?: boolean } = {},
  ): Promise<null | Record<string, unknown>> => {
    const query = database
      .select(ownSelection())
      .from(table)
      .where(eq(primaryCursor, id))
      .limit(1);
    const [row] = forUpdate ? await query.for("update") : await query;

    return row ?? null;
  };

  return {
    collectionFields,
    fields,
    galleryFieldNames: Object.keys(contentFileCollectionFields(definition)),
    idPrefixedSlug: hasIdPrefixedSlug(fields),
    ownSelection,
    projectRow,
    readOne,
    ...createSlugNormalizer(definition.id, fields),
  };
};
