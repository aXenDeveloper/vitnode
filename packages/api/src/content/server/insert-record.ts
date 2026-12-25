import type {
  PgColumn,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import type { AnyContentTypeDefinition, ContentFieldMap } from "../types";
import type { ContentAdvancedStore } from "./advanced-store";
import type { ContentFileReferenceOptions } from "./files";
import type { ContentDatabase } from "./service";
import type { ContentSlugNormalizer } from "./slugs";

import { resolveContentContainerAssignment } from "../containers/server/assignment";
import { requireContentId } from "../ids";
import { assertContentFileReferences } from "./files";
import { toInsertColumns } from "./query";
import { reserveContentId } from "./slugs";
import { assertContentThreadPlacement } from "./thread";

// Both services pass only schema-validated values. File assignment still
// needs checking here because an upload may belong to another field.
export const insertContentRecord = async (
  c: Context,
  tx: ContentDatabase,
  {
    columns,
    definition,
    fields,
    idPrefixedSlug,
    ownSelection,
    store,
    systemValues,
    table,
    withCreateSlugs,
  }: {
    columns: Record<string, PgColumn>;
    definition: AnyContentTypeDefinition;
    fields: ContentFieldMap;
    idPrefixedSlug: boolean;
    ownSelection: () => Record<string, PgColumn>;
    store: ContentAdvancedStore | undefined;
    /** Generated columns to write instead of their defaults. Never from a request. */
    systemValues?: Record<string, unknown>;
    table: PgTableWithColumns<TableConfig>;
    withCreateSlugs: ContentSlugNormalizer["withCreateSlugs"];
  },
  parsed: Record<string, unknown>,
  /** The values this create copies, whose files it may keep. */
  existing?: ContentFileReferenceOptions["existing"],
) => {
  const contentTypeId = definition.id;
  await assertContentFileReferences(c, definition, parsed, tx, { existing });
  await resolveContentContainerAssignment(tx, definition, parsed);
  await assertContentThreadPlacement(
    tx,
    { columns, definition, table },
    {
      id: null,
      values: parsed,
    },
  );

  // An `idPrefix` slug needs the id before the row exists.
  const reservedId = idPrefixedSlug
    ? requireContentId(
        definition.idStrategy,
        await reserveContentId(tx, table),
        contentTypeId,
      )
    : null;
  const [row] = await tx
    .insert(table)
    .values({
      ...toInsertColumns(fields, withCreateSlugs(parsed, { id: reservedId })),
      ...systemValues,
      ...(reservedId === null ? {} : { id: reservedId }),
    })
    .returning(ownSelection());

  // In the row's transaction, or a rolled-back create would leave junction rows
  // pointing at nothing.
  const itemId = requireContentId(definition.idStrategy, row.id, contentTypeId);
  if (store?.enabled) await store.write(tx, itemId, parsed);

  return { itemId, row };
};
