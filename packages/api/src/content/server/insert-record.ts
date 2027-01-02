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

interface RecordInsertOptions {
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
}

const validateRecord = async (
  c: Context,
  tx: ContentDatabase,
  { columns, definition, table }: RecordInsertOptions,
  parsed: Record<string, unknown>,
  existing?: ContentFileReferenceOptions["existing"],
): Promise<void> => {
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
};

// Both services pass only schema-validated values. File assignment still
// needs checking here because an upload may belong to another field.
export const insertContentRecord = async (
  c: Context,
  tx: ContentDatabase,
  options: RecordInsertOptions,
  parsed: Record<string, unknown>,
  /** The values this create copies, whose files it may keep. */
  existing?: ContentFileReferenceOptions["existing"],
) => {
  const {
    definition,
    fields,
    idPrefixedSlug,
    ownSelection,
    store,
    systemValues,
    table,
    withCreateSlugs,
  } = options;
  const contentTypeId = definition.id;
  await validateRecord(c, tx, options, parsed, existing);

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

/**
 * Records with generated slug keys (such as replies) can be matched after one
 * INSERT without assuming RETURNING order. Keep the existing insertion order
 * where placement or collection writes might depend on a preceding record.
 */
export const insertHistoricalRecords = async (
  c: Context,
  tx: ContentDatabase,
  options: RecordInsertOptions,
  inputs: {
    parsed: Record<string, unknown>;
    systemValues: Record<string, unknown>;
  }[],
) => {
  const { definition, fields, ownSelection, store, table, withCreateSlugs } =
    options;
  const { thread } = definition;
  const slug = fields.slug;
  const prefixed = slug?.kind === "slug" && slug.idPrefix;
  if (
    inputs.length < 2 ||
    store?.enabled ||
    slug?.kind !== "slug" ||
    (!slug.generated && !prefixed) ||
    (options.idPrefixedSlug && !prefixed) ||
    inputs.length * Object.keys(options.columns).length > 50_000 ||
    (thread.enabled &&
      inputs.some(({ parsed }) => {
        const parent = parsed[thread.parentField];

        return parent !== undefined && parent !== null;
      }))
  ) {
    const records: Awaited<ReturnType<typeof insertContentRecord>>[] = [];
    for (const { parsed, systemValues } of inputs) {
      const record = await insertContentRecord(
        c,
        tx,
        { ...options, systemValues },
        parsed,
      );
      records.push(record);
    }

    return records;
  }

  const values: Record<string, unknown>[] = [];
  const keys: string[] = [];
  for (const { parsed, systemValues } of inputs) {
    await validateRecord(c, tx, options, parsed);
    const id = prefixed
      ? requireContentId(
          definition.idStrategy,
          await reserveContentId(tx, table),
          definition.id,
        )
      : null;
    const normalized = withCreateSlugs(parsed, { id });
    if (typeof normalized.slug !== "string") {
      throw new Error("Missing generated slug.");
    }
    keys.push(normalized.slug);
    values.push({
      ...toInsertColumns(fields, normalized),
      ...systemValues,
      ...(id === null ? {} : { id }),
    });
  }
  if (new Set(keys).size !== keys.length) {
    throw new Error("Duplicate slug in the batch.");
  }
  const rows = await tx.insert(table).values(values).returning(ownSelection());
  const bySlug = new Map(rows.map(row => [row.slug, row]));
  if (rows.length !== keys.length || bySlug.size !== keys.length) {
    throw new Error("Ambiguous historical record in the insert result.");
  }

  return keys.map(key => {
    const row = bySlug.get(key);
    if (!row) throw new Error("Missing historical record.");
    const itemId = requireContentId(
      definition.idStrategy,
      row.id,
      definition.id,
    );

    return { itemId, row };
  });
};
