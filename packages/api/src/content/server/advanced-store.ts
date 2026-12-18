import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import {
  and,
  asc,
  eq,
  getColumnTable,
  getTableName,
  inArray,
  sql,
} from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";

import { forEachSqlBatch } from "@/lib/sql-batches";

import type { ContentId, ContentIdStrategy } from "../ids";
import type { AnyContentTypeDefinition, ContentRelationFilter } from "../types";
import type { ContentDatabase } from "./service";
import type { ContentAdvancedTables } from "./types";

import {
  CONTENT_ADVANCED_CODES,
  CONTENT_COLLECTION_FIRST_POSITION,
} from "../const";
import { ContentAdvancedInputError, ContentEngineError } from "../errors";
import {
  compareContentIds,
  contentIdKey,
  contentIdsOf,
  contentRelationStrategy,
  parseContentId,
  requireContentId,
} from "../ids";
import {
  asContentReferenceCollection,
  contentInnerFields,
  isContentCollectionField,
} from "../paths";
import { updateContentRows } from "./batch-write";
import { toColumnValues } from "./query";

/** One repeatable child, as it is written back. */
type ChildValues = Record<string, unknown>;

interface CollectionWrite {
  apply: () => Promise<void>;
  fields: string[];
}

/** Prepare only under the parent row lock. Custom stores may still implement diff/write separately. */
export const prepareCollectionWrite = async (
  store: ContentAdvancedStore | undefined,
  tx: ContentDatabase,
  id: ContentId,
  patch: Record<string, unknown>,
): Promise<CollectionWrite> => {
  if (store?.prepareWrite) return await store.prepareWrite(tx, id, patch);
  const fields = (await store?.diff(tx, id, patch)) ?? [];
  return {
    fields,
    apply: async () => {
      if (fields.length) await store?.write(tx, id, patch);
    },
  };
};

export interface ContentAdvancedStore {
  diff: (
    tx: ContentDatabase,
    itemId: ContentId,
    patch: Record<string, unknown>,
  ) => Promise<string[]>;
  /** Whether the content type declares any advanced collection at all. */
  readonly enabled: boolean;
  /** The collection field names, in declaration order. */
  readonly fields: string[];
  load: (
    itemId: ContentId,
    database: ContentDatabase,
    only?: readonly string[],
  ) => Promise<Record<string, unknown>>;

  loadMany: (
    itemIds: readonly ContentId[],
    database: ContentDatabase,
    only?: readonly string[],
  ) => Promise<Map<ContentId, Record<string, unknown>>>;

  membershipCondition: (
    field: string,
    filter: ContentRelationFilter,
  ) => SQL | undefined;

  prepareRestore: (
    tx: ContentDatabase,
    itemId: ContentId,
    patch: Record<string, unknown>,
  ) => Promise<{
    missingRelations: { field: string; ids: ContentId[] }[];
    patch: Record<string, unknown>;
  }>;

  prepareWrite?: (
    tx: ContentDatabase,
    id: ContentId,
    patch: Record<string, unknown>,
  ) => Promise<CollectionWrite>;

  targetTable: (field: string) => null | PgTable;
  /** Applies a patch's collection half. Returns the fields that moved. */
  write: (
    tx: ContentDatabase,
    itemId: ContentId,
    patch: Record<string, unknown>,
  ) => Promise<string[]>;
}

/** The row shape a relation's junction table holds, in write order. */
interface JunctionRow {
  createdAt?: Date;
  relatedItemId: ContentId;
}

const sameJunction = (
  current: readonly JunctionRow[],
  desired: readonly ContentId[],
): boolean =>
  current.length === desired.length &&
  current.every(
    (row, index) =>
      contentIdKey(row.relatedItemId) === contentIdKey(desired[index]),
  );

const normalizeTargets = (
  ids: readonly ContentId[],
  ordered: boolean,
  strategy: ContentIdStrategy,
): ContentId[] =>
  ordered
    ? [...ids]
    : [...ids].sort((a, b) => compareContentIds(strategy, a, b));

const sameChildValues = (
  leaves: readonly string[],
  current: ChildValues,
  desired: ChildValues,
): boolean =>
  leaves.every(leaf => {
    const before = current[leaf];
    const after = desired[leaf];

    if (before instanceof Date) {
      return (
        after !== null &&
        after !== undefined &&
        before.getTime() === new Date(after as string).getTime()
      );
    }

    return before === after;
  });

export const createContentAdvancedStore = <
  TDefinition extends AnyContentTypeDefinition,
>({
  definition,
  table,
  tables,
}: {
  definition: TDefinition;
  table: PgTable;
  tables: ContentAdvancedTables;
}): ContentAdvancedStore => {
  const contentTypeId = definition.id;
  const fields = definition.fields;
  const collectionNames = Object.keys(fields).filter(name =>
    isContentCollectionField(fields[name]),
  );
  const baseColumns = table as unknown as Record<string, PgColumn>;

  const ownerId = (value: unknown): ContentId =>
    requireContentId(definition.idStrategy, value, contentTypeId);

  const targetStrategies = new Map<string, ContentIdStrategy>();
  const targetStrategy = (field: string): ContentIdStrategy => {
    const cached = targetStrategies.get(field);
    if (cached) return cached;

    const fieldValue = fields[field];
    const strategy =
      fieldValue.kind === "relation"
        ? contentRelationStrategy(definition, fieldValue)
        : "serial";
    targetStrategies.set(field, strategy);

    return strategy;
  };

  const targetId = (field: string, value: unknown): ContentId =>
    requireContentId(targetStrategy(field), value, contentTypeId);

  const targetIds = (field: string, values: readonly unknown[]): ContentId[] =>
    contentIdsOf(targetStrategy(field), values);

  const tableOf = (table: unknown) =>
    table
      ? { columns: table as Record<string, PgColumn>, table: table as PgTable }
      : null;

  const leafNamesOf = (field: string): string[] =>
    Object.keys(contentInnerFields(fields[field]));

  const targetColumns = new Map<string, null | PgColumn>();
  const relationTargetColumn = (field: string): null | PgColumn => {
    const cached = targetColumns.get(field);
    if (cached !== undefined) return cached;

    const junction = tables.junctions[field];
    const resolved = junction
      ? (getTableConfig(junction as unknown as PgTable)
          .foreignKeys.map(foreignKey => foreignKey.reference())
          // Drizzle is configured with no `casing` transform, so a column is
          // named by its object key on both sides - `relatedItemId` here and
          // `relatedItemId` in SQL.
          .find(reference =>
            reference.columns.some(column => column.name === "relatedItemId"),
          )?.foreignColumns[0] ?? null)
      : null;

    targetColumns.set(field, resolved);

    return resolved;
  };

  const assertTargetsExist = async (
    tx: ContentDatabase,
    field: string,
    ids: readonly ContentId[],
  ): Promise<void> => {
    if (ids.length === 0) return;

    const target = relationTargetColumn(field);
    if (!target) return;

    const rows = await tx
      .select({ id: target })
      .from(getColumnTable(target))
      .where(inArray(target, [...ids]));

    const found = new Set(
      rows.map(row => contentIdKey(targetId(field, row.id))),
    );
    const missing = ids.filter(id => !found.has(contentIdKey(id)));
    if (missing.length === 0) return;

    // The noun follows the kind, because the two mean different things to
    // whoever reads the message: a missing relation target is another record
    // somebody deleted, and a missing gallery entry is a stored file that is
    // gone. `assertContentFileReferences` normally answers first for a file
    // field - this is the net under it, and under a direct service call.
    const isFile = fields[field].kind === "file";
    const noun = isFile
      ? missing.length === 1
        ? "a file"
        : "files"
      : missing.length === 1
        ? "a record"
        : "records";

    throw new ContentAdvancedInputError({
      code: CONTENT_ADVANCED_CODES.missingTarget,
      contentTypeId,
      field,
      ids: missing,
      message: `${isFile ? "File field" : "Relation"} "${field}" references ${noun} that no longer exist: ${missing.join(", ")}.`,
    });
  };

  const readJunction = async (
    field: string,
    itemIds: readonly ContentId[],
    database: ContentDatabase,
  ): Promise<Map<string, JunctionRow[]>> => {
    const junction = tableOf(tables.junctions[field]);
    const result = new Map<string, JunctionRow[]>();
    if (!junction || itemIds.length === 0) return result;

    const rows = await database
      .select({
        createdAt: junction.columns.createdAt,
        itemId: junction.columns.itemId,
        relatedItemId: junction.columns.relatedItemId,
      })
      .from(junction.table)
      .where(inArray(junction.columns.itemId, [...itemIds]))
      .orderBy(asc(junction.columns.itemId), asc(junction.columns.position));

    for (const row of rows) {
      const itemKey = contentIdKey(ownerId(row.itemId));
      const list = result.get(itemKey) ?? [];
      list.push({
        createdAt: row.createdAt instanceof Date ? row.createdAt : undefined,
        relatedItemId: targetId(field, row.relatedItemId),
      });
      result.set(itemKey, list);
    }

    return result;
  };

  const readChildren = async (
    field: string,
    itemIds: readonly ContentId[],
    database: ContentDatabase,
  ): Promise<Map<string, ChildValues[]>> => {
    const child = tableOf(tables.repeatables[field]);
    const result = new Map<string, ChildValues[]>();
    if (!child || itemIds.length === 0) return result;

    const leaves = leafNamesOf(field);
    const rows = await database
      .select({
        id: child.columns.id,
        itemId: child.columns.itemId,
        ...Object.fromEntries(leaves.map(leaf => [leaf, child.columns[leaf]])),
      })
      .from(child.table)
      .where(inArray(child.columns.itemId, [...itemIds]))
      .orderBy(asc(child.columns.itemId), asc(child.columns.position));

    for (const row of rows) {
      const values = row as ChildValues;
      const itemKey = contentIdKey(ownerId(values.itemId));
      const list = result.get(itemKey) ?? [];
      list.push({
        id: Number(values.id),
        ...Object.fromEntries(leaves.map(leaf => [leaf, values[leaf]])),
      });
      result.set(itemKey, list);
    }

    return result;
  };

  /**
   * Rewrites one collection's rows to exactly `desired`, in two passes.
   *
   * The passes exist because of `UNIQUE (itemId, position)`: moving row A from
   * slot 0 to slot 1 while row B still sits in slot 1 violates it *during* the
   * statement even though the final state is fine. So every surviving row is
   * first parked at a negative slot - a space no settled row ever occupies - and
   * a single final `UPDATE` maps the whole set back to `0..n-1` at once. No
   * deferrable constraint, no delete-and-recreate, and identity survives.
   */
  const settlePositions = async (
    tx: ContentDatabase,
    target: { columns: Record<string, PgColumn>; table: PgTable },
    itemId: ContentId,
  ): Promise<void> => {
    await tx
      .update(target.table)
      .set({ position: sql`-${target.columns.position} - 1` })
      .where(eq(target.columns.itemId, itemId));
  };

  const parked = (index: number): number =>
    -(index - CONTENT_COLLECTION_FIRST_POSITION + 1);

  type CollectionChange =
    | {
        current: ChildValues[];
        desired: ChildValues[];
        field: string;
        kind: "repeatable";
      }
    | {
        current: JunctionRow[];
        desired: ContentId[];
        field: string;
        kind: "relation";
      };

  const insertRows = async (
    tx: ContentDatabase,
    table: PgTable,
    rows: ChildValues[],
  ) => {
    if (!rows.length) return;
    await forEachSqlBatch(rows, Object.keys(rows[0]).length, page =>
      tx.insert(table).values(page),
    );
  };

  const writeRelation = async (
    tx: ContentDatabase,
    itemId: ContentId,
    {
      current,
      desired,
      field,
    }: Extract<CollectionChange, { kind: "relation" }>,
  ): Promise<void> => {
    const junction = tableOf(tables.junctions[field]);
    if (!junction) return;

    const keep = new Set(desired.map(contentIdKey));
    const removed = current
      .filter(row => !keep.has(contentIdKey(row.relatedItemId)))
      .map(row => row.relatedItemId);

    if (removed.length > 0) {
      await tx
        .delete(junction.table)
        .where(
          and(
            eq(junction.columns.itemId, itemId),
            inArray(junction.columns.relatedItemId, removed),
          ),
        );
    }

    const existing = new Set(
      current.map(row => contentIdKey(row.relatedItemId)),
    );
    const positions: [ContentId, ChildValues][] = [];
    const inserted: ChildValues[] = [];
    for (const [index, relatedItemId] of desired.entries()) {
      const position = parked(index);
      if (existing.has(contentIdKey(relatedItemId)))
        positions.push([relatedItemId, { position }]);
      else inserted.push({ itemId, position, relatedItemId });
    }
    await updateContentRows(
      tx,
      junction.table,
      eq(junction.columns.itemId, itemId),
      "relatedItemId",
      positions,
    );
    await insertRows(tx, junction.table, inserted);

    if (desired.length > 0) await settlePositions(tx, junction, itemId);
  };

  const writeRepeatable = async (
    tx: ContentDatabase,
    itemId: ContentId,
    {
      current,
      desired,
      field,
    }: Extract<CollectionChange, { kind: "repeatable" }>,
  ): Promise<void> => {
    const child = tableOf(tables.repeatables[field]);
    if (!child) return;

    const leaves = leafNamesOf(field);
    const inner = contentInnerFields(fields[field]);
    const byId = new Map(current.map(row => [Number(row.id), row] as const));

    // A child id the caller sent that does not belong to this record is a
    // mistake worth naming: silently creating a new row instead would look like
    // it worked and quietly duplicate the entry the caller meant to edit.
    // A repeated ID keeps its last position and values, as in sequential writes.
    const positions = new Map<number, number>();
    for (const [index, row] of desired.entries()) {
      if (typeof row.id === "number") positions.set(row.id, parked(index));
    }
    const foreign = [...positions.keys()].filter(id => !byId.has(id));
    if (foreign.length > 0) {
      throw new ContentAdvancedInputError({
        code: CONTENT_ADVANCED_CODES.missingChild,
        contentTypeId,
        field,
        ids: foreign,
        message: `Repeatable "${field}" was sent ${foreign.length === 1 ? "an entry" : "entries"} that do not belong to this record: ${foreign.join(", ")}. Omit \`id\` to add a new entry.`,
      });
    }

    const removed = [...byId.keys()].filter(id => !positions.has(id));
    if (removed.length > 0) {
      await tx
        .delete(child.table)
        .where(
          and(
            eq(child.columns.itemId, itemId),
            inArray(child.columns.id, removed),
          ),
        );
    }

    // A value-only edit must not rewrite the positions or untouched rows.
    const reorder = desired.some(
      (row, index) => row.id !== current[index]?.id || row.id === undefined,
    );
    const updates: [ContentId, ChildValues][] = [];
    const inserted: ChildValues[] = [];
    for (const [index, row] of desired.entries()) {
      if (typeof row.id === "number") {
        if (positions.get(row.id) !== parked(index)) continue;
        const previous = byId.get(row.id);
        if (previous && sameChildValues(leaves, previous, row)) continue;
      }
      const values = toColumnValues(
        inner,
        Object.fromEntries(leaves.map(leaf => [leaf, row[leaf] ?? null])),
      );
      if (typeof row.id === "number") updates.push([row.id, values]);
      else inserted.push({ ...values, itemId, position: parked(index) });
    }

    const owner = eq(child.columns.itemId, itemId);
    await updateContentRows(tx, child.table, owner, "id", updates);
    if (reorder)
      await updateContentRows(
        tx,
        child.table,
        owner,
        "id",
        [...positions].map(([id, position]) => [id, { position }]),
      );

    await insertRows(tx, child.table, inserted);
    if (reorder) await settlePositions(tx, child, itemId);
  };

  const plan = async (
    tx: ContentDatabase,
    itemId: ContentId,
    patch: Record<string, unknown>,
  ): Promise<CollectionChange[]> => {
    const changes: CollectionChange[] = [];

    for (const field of collectionNames) {
      const value = patch[field];
      if (value === undefined) continue;

      const relation = asContentReferenceCollection(fields[field]);
      if (relation) {
        if (!Array.isArray(value)) continue;

        const desired = normalizeTargets(
          targetIds(field, value),
          relation.ordered,
          targetStrategy(field),
        );
        const current =
          (await readJunction(field, [itemId], tx)).get(contentIdKey(itemId)) ??
          [];

        if (sameJunction(current, desired)) continue;

        changes.push({ current, desired, field, kind: "relation" });
        continue;
      }

      if (fields[field].kind !== "repeatable") continue;
      if (!Array.isArray(value)) continue;

      const desired = value as ChildValues[];
      const current =
        (await readChildren(field, [itemId], tx)).get(contentIdKey(itemId)) ??
        [];
      const leaves = leafNamesOf(field);

      const unchanged =
        current.length === desired.length &&
        current.every((row, index) => {
          const next = desired[index];
          // Identity first: two entries that swapped places have moved even if
          // every value is identical, and an entry with no `id` is new whatever
          // it holds.
          if (next.id !== row.id) return false;

          return sameChildValues(leaves, row, next);
        });

      if (unchanged) continue;

      changes.push({ current, desired, field, kind: "repeatable" });
    }

    return changes;
  };

  const selected = (only?: readonly string[]): string[] =>
    only === undefined
      ? collectionNames
      : collectionNames.filter(field => only.includes(field));

  // Every method a no-op, so a content type with no advanced collection can be
  // handed the same object every other one gets and pay for nothing.
  if (!collectionNames.length)
    return {
      diff: async () => Promise.resolve([]),
      enabled: false,
      fields: [],
      load: async () => Promise.resolve({}),
      loadMany: async () => Promise.resolve(new Map()),
      membershipCondition: () => undefined,
      prepareRestore: async (_tx, _itemId, patch) =>
        Promise.resolve({ missingRelations: [], patch }),
      targetTable: () => null,
      write: async () => Promise.resolve([]),
    };

  const prepareWrite = async (
    tx: ContentDatabase,
    itemId: ContentId,
    patch: Record<string, unknown>,
  ): Promise<CollectionWrite> => {
    const changes = await plan(tx, itemId, patch);
    return {
      fields: changes.map(change => change.field),
      apply: async () => {
        for (const change of changes) {
          if (change.kind === "relation") {
            await assertTargetsExist(tx, change.field, change.desired);
            await writeRelation(tx, itemId, change);
          } else {
            await writeRepeatable(tx, itemId, change);
          }
        }
      },
    };
  };

  const loadMany: ContentAdvancedStore["loadMany"] = async (
    itemIds,
    database,
    only,
  ) => {
    const wanted = selected(only);
    const result = new Map<ContentId, Record<string, unknown>>();
    const byKey = new Map<string, Record<string, unknown>>();
    for (const itemId of itemIds) {
      const entry = Object.fromEntries(wanted.map(field => [field, []]));
      result.set(itemId, entry);
      byKey.set(contentIdKey(itemId), entry);
    }
    if (itemIds.length === 0) return result;

    // One statement per field, side by side: each writes only its own key.
    await Promise.all(
      wanted.map(async field => {
        if (tables.junctions[field]) {
          const rows = await readJunction(field, itemIds, database);
          for (const [itemKey, list] of rows) {
            const entry = byKey.get(itemKey);
            if (!entry) continue;
            entry[field] = list.map(row => row.relatedItemId);
          }

          return;
        }

        const rows = await readChildren(field, itemIds, database);
        for (const [itemKey, list] of rows) {
          const entry = byKey.get(itemKey);
          if (!entry) continue;
          entry[field] = list;
        }
      }),
    );

    return result;
  };

  return {
    prepareWrite,
    diff: async (tx, itemId, patch) =>
      (await plan(tx, itemId, patch)).map(change => change.field),

    enabled: true,

    fields: collectionNames,

    load: async (itemId, database, only) =>
      (await loadMany([itemId], database, only)).get(itemId) ?? {},
    loadMany,

    prepareRestore: async (tx, itemId, patch) => {
      const prepared: Record<string, unknown> = { ...patch };
      const missingRelations: { field: string; ids: ContentId[] }[] = [];

      for (const field of collectionNames) {
        const value = prepared[field];
        if (!Array.isArray(value)) continue;

        if (tables.junctions[field]) {
          const ids = targetIds(field, value);
          const target = relationTargetColumn(field);
          if (!target || ids.length === 0) continue;

          const rows = await tx
            .select({ id: target })
            .from(getColumnTable(target))
            .where(inArray(target, ids));
          const found = new Set(
            rows.map(row => contentIdKey(targetId(field, row.id))),
          );
          const missing = ids.filter(id => !found.has(contentIdKey(id)));

          if (missing.length > 0)
            missingRelations.push({ field, ids: missing });
          continue;
        }

        // A child whose identifier is gone is recreated rather than matched:
        // dropping `id` is exactly the "create a new one" branch of the write
        // protocol, so the entry comes back with its values and a fresh id.
        const current =
          (await readChildren(field, [itemId], tx)).get(contentIdKey(itemId)) ??
          [];
        const known = new Set(current.map(row => Number(row.id)));

        prepared[field] = (value as ChildValues[]).map(row => {
          if (typeof row.id === "number" && known.has(row.id)) return row;

          // Dropping `id` is the "create a new one" branch of the write
          // protocol, so the entry comes back with its values and a fresh id.
          return Object.fromEntries(
            Object.entries(row).filter(([key]) => key !== "id"),
          );
        });
      }

      return { missingRelations, patch: prepared };
    },

    membershipCondition: (field, filter) => {
      const junction = tableOf(tables.junctions[field]);
      if (!junction) {
        throw new ContentEngineError(
          `Field "${field}" is not a to-many relation, so it has no membership filter.`,
          { contentTypeId },
        );
      }

      const contains = parseContentId(targetStrategy(field), filter.contains);
      if (contains === null) return sql`false`;

      // Correlated, so the planner uses the junction's primary key and stops at
      // the first matching row - and the outer query needs no `DISTINCT` to keep
      // one record from appearing once per matching target.
      return sql`exists (select 1 from ${junction.table} where ${junction.columns.itemId} = ${baseColumns.id} and ${junction.columns.relatedItemId} = ${contains})`;
    },

    targetTable: field => {
      const column = relationTargetColumn(field);

      return column ? getColumnTable(column) : null;
    },

    write: async (tx, itemId, patch) => {
      const prepared = await prepareWrite(tx, itemId, patch);
      await prepared.apply();
      return prepared.fields;
    },
  };
};

/** The generated junction table's name, for diagnostics and tests. */
export const contentJunctionTableName = (
  tables: ContentAdvancedTables,
  field: string,
): null | string => {
  const junction = tables.junctions[field];

  return junction ? getTableName(junction as unknown as PgTable) : null;
};
