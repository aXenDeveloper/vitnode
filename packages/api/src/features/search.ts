import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import {
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  notExists,
  or,
  sql,
} from "drizzle-orm";

import type { PersonalDataTx } from "@/lib/personal-data";
import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { SearchDocument, SearchIndexer } from "@/models/search";

import { core_search_index } from "@/database/search";
import { tablePath } from "@/routing/path";

import type { FeatureRuntime, FeatureScope } from "./context";
import type {
  AnyFeatureRow,
  FeatureEffect,
  ResolvedFeature,
  ResolvedFeatureTable,
} from "./define";
import type { FeaturePgTable } from "./tables";

import { humanize } from "./columns";
import { tableOf, visibleRows } from "./context";
import { childrenOf, featureTableName, referencesOf } from "./define";
import { publicFiles, storedPictureOf } from "./pictures";
import { featureItemType, FEATURES_PLUGIN_ID } from "./plugin-id";
import { todayIn } from "./schema";
import { isWhen } from "./times";

/** Text columns that name a row, as the pages know them. */
export const NAMES = new Set([
  "headline",
  "name",
  "question",
  "subject",
  "title",
]);
const EXCERPT_LENGTH = 80;

interface SearchColumns {
  /** The text that is found, and shown under the title. */
  content: string[];
  /** Whether every row has a one-line title; else a row is called what its text starts with. */
  isNamed: boolean;
  title: string;
}

/** Which columns a row is found by, or `null` when it has no text. */
const searchColumnsOf = ({
  columns,
}: ResolvedFeatureTable): null | SearchColumns => {
  const texts = Object.entries(columns).filter(
    ([, { kind }]) => kind === "text",
  );
  const lines = texts.filter(
    ([, { default: preset, multiline, optional }]) =>
      !multiline && !optional && preset === undefined,
  );
  const named = lines.find(([key]) => NAMES.has(key)) ?? lines.at(0);
  const title = (named ?? texts.at(0))?.[0];
  if (title === undefined) return null;

  return {
    content: texts.flatMap(([key]) => (named?.[0] === key ? [] : [key])),
    isNamed: named !== undefined,
    title,
  };
};

/**
 * Whether everyone may read rows of a table, and of all tables they refer to.
 * Which ones is for {@link guestCondition} to say.
 */
const isOpen = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  path: readonly string[] = [],
): boolean =>
  table.read.by === "everyone" &&
  referencesOf(table).every(({ table: name }) => {
    const parent = feature.tables.get(name);

    return (
      name === table.name ||
      path.includes(name) ||
      (parent !== undefined && isOpen(feature, parent, [...path, table.name]))
    );
  });

/** What decides, in each table, which rows of `table` a guest sees. */
const decidingKeys = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  path: readonly string[] = [],
): Map<string, Set<string>> => {
  const keys = new Map<string, Set<string>>();
  const add = (name: string, more: Iterable<string>) => {
    const all = new Set([...(keys.get(name) ?? []), ...more]);
    if (all.size > 0) keys.set(name, all);
  };
  add(table.name, Object.keys(table.read.where));
  for (const { key, table: name } of referencesOf(table)) {
    const nested = table.read.where[key];
    if (typeof nested === "object" && nested !== null) {
      add(name, Object.keys(nested));
    }
    const parent = feature.tables.get(name);
    if (!parent || name === table.name || path.includes(name)) continue;
    for (const [other, more] of decidingKeys(feature, parent, [
      ...path,
      table.name,
    ])) {
      add(other, more);
    }
  }

  return keys;
};

/**
 * Whether an action on another row changes what the index has of these. Only
 * the row itself and the rows it refers to are indexed again, so such a table
 * would show what is hidden by now.
 */
const isChangedFromElsewhere = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
): boolean => {
  const deciding = decidingKeys(feature, table);

  return [...feature.tables.values()].some(({ actions, columns }) =>
    Object.values(actions).some(({ also = {} }) =>
      Object.entries(also).some(([target, effect]) => {
        const referred =
          columns[target]?.kind === "ref" ? columns[target].table : undefined;
        // The row an action's own row points at is indexed again with it.
        if (referred === table.name) return false;
        const set =
          referred === undefined
            ? (effect as FeatureEffect<Record<string, unknown>>).set
            : effect;

        return Object.keys(set).some(
          key =>
            deciding.get(referred ?? target)?.has(key) === true ||
            (target === table.name && table.columns[key]?.kind === "text"),
        );
      }),
    ),
  );
};

/**
 * Whether the rows of a table are found by the site's search: things everyone
 * may read, and not what belongs to one of them, such as a comment or a vote.
 * A row with a page of its own always counts as a thing.
 */
export const isSearchable = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
): boolean =>
  searchColumnsOf(table) !== null &&
  (table.rowPages ||
    referencesOf(table).every(({ column }) => column.optional === true)) &&
  isOpen(feature, table) &&
  !isChangedFromElsewhere(feature, table);

const searchableTables = (feature: ResolvedFeature): ResolvedFeatureTable[] =>
  [...feature.tables.values()].filter(table => isSearchable(feature, table));

/**
 * What the rows of each table in the index are called, by table: like the
 * feature for the one it is about, and like the table for any other.
 */
export const searchTitles = (
  feature: ResolvedFeature,
): Record<string, string> => {
  const tables = searchableTables(feature);
  const main = tables.find(({ rowPages }) => rowPages) ?? tables.at(0);

  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      name === main?.name ? feature.title : humanize(name),
    ]),
  );
};

/** The scope of somebody who is not signed in, whom the index is made for. */
const guestScope = (
  runtime: FeatureRuntime,
  db: PersonalDataTx | Context["var"]["db"],
): FeatureScope => ({
  ...runtime,
  db,
  fileUrl: () => null,
  today: todayIn(runtime.timeZone),
  viewer: null,
});

const hasValues = (
  row: AnyFeatureRow,
  values: Readonly<Record<string, unknown>>,
): boolean =>
  Object.entries(values).every(
    ([key, value]) => (row[key] ?? null) === (value ?? null),
  );

/**
 * Where a table's rows are shown: their own pages start with `rows`, or else
 * the first of `pages` that lists a row, or the feature's own page.
 */
const placeOf = (
  { name, pages, tables }: ResolvedFeature,
  table: ResolvedFeatureTable,
) => {
  const first = [...tables.values()].find(({ rowPages }) => rowPages);
  const isListed = pages
    .filter(page => page.table === table.name)
    // A page without `where` has what the others leave.
    .sort((a, b) => Object.keys(b.where).length - Object.keys(a.where).length);

  return {
    main: `/${name}`,
    pages: isListed.map(page => ({
      url: `/${name}/${page.name}`,
      // What is upcoming today is past tomorrow, and the index doesn't notice.
      where: Object.fromEntries(
        Object.entries(page.where).filter(
          ([key, value]) => !isWhen(table.columns[key], value),
        ),
      ),
    })),
    rows: table.rowPages
      ? first?.name === table.name
        ? `/${name}/`
        : `/${name}/${tablePath(table.name)}/`
      : null,
  };
};

/** The page a row is shown on. */
export const rowUrl = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  row: AnyFeatureRow,
): string => {
  const { main, pages, rows } = placeOf(feature, table);

  return rows === null
    ? (pages.find(({ where }) => hasValues(row, where))?.url ?? main)
    : `${rows}${String(row.id)}`;
};

const textOf = (row: AnyFeatureRow, key: string): string => {
  const value = row[key];

  return typeof value === "string" ? value.trim() : "";
};

const titleOf = (
  row: AnyFeatureRow,
  { isNamed, title }: SearchColumns,
): string => {
  const text = textOf(row, title);

  return (
    (isNamed ? text : text.slice(0, EXCERPT_LENGTH).trim()) ||
    `#${String(row.id)}`
  );
};

/** The part of a `where` that is about the row itself. */
const ownValues = (
  where: Readonly<Record<string, unknown>>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(where).filter(
      ([, value]) => typeof value !== "object" || value === null,
    ),
  );

/** What everyone finds of `rows`; a row that is hidden has no document. */
const documentsOf = async (
  c: Context,
  runtime: FeatureRuntime,
  table: ResolvedFeatureTable,
  rows: readonly Record<string, unknown>[],
): Promise<SearchDocument[]> => {
  const { feature } = runtime;
  const columns = searchColumnsOf(table);
  if (!columns || rows.length === 0) return [];
  const { pg } = tableOf(runtime, table.name);
  const db = c.get("db");
  // Only what other rows decide has to be asked for.
  const isElsewhere = [...decidingKeys(feature, table).keys()].some(
    name => name !== table.name,
  );
  const candidates = (rows as AnyFeatureRow[]).filter(row =>
    hasValues(row, ownValues(table.read.where)),
  );
  const condition = isElsewhere
    ? visibleRows(guestScope(runtime, db), table.name, pg)
    : undefined;
  const visible = condition
    ? new Set<unknown>(
        (
          await db
            .select({ id: pg.id })
            .from(pg)
            .where(
              and(
                inArray(
                  pg.id,
                  rows.map(({ id }) => id),
                ),
                condition,
              ),
            )
        ).map(({ id }) => id),
      )
    : null;
  const shown = candidates.filter(
    ({ id }) => visible === null || visible.has(id),
  );
  const pictures = await publicFiles(
    c.get("db"),
    shown.flatMap(row => storedPictureOf(table, row) ?? []),
  );

  return shown.map(row => {
    const picture = storedPictureOf(table, row);

    return {
      authorIds: row.userId === null ? [] : [row.userId],
      content: columns.content
        .map(key => textOf(row, key))
        .filter(Boolean)
        .join("\n"),
      createdAt: new Date(row.createdAt),
      imageId: picture !== null && pictures.has(picture) ? picture : null,
      itemId: row.id,
      itemType: featureItemType(feature.name, table.name),
      pluginId: FEATURES_PLUGIN_ID,
      title: titleOf(row, columns),
      url: rowUrl(feature, table, row),
    };
  });
};

const isGone = (
  db: PersonalDataTx | Context["var"]["db"],
  pg: FeaturePgTable,
) =>
  notExists(
    db
      .select({ id: pg.id })
      .from(pg)
      .where(sql`${pg.id}::text = ${core_search_index.itemId}`),
  );

/** The tables that may lose rows when one of `name` is deleted. */
const tablesBelow = (
  feature: ResolvedFeature,
  name: string,
  seen = new Set<string>(),
): ReadonlySet<string> => {
  for (const { table } of childrenOf(feature, name)) {
    if (seen.has(table.name)) continue;
    seen.add(table.name);
    tablesBelow(feature, table.name, seen);
  }

  return seen;
};

/** Takes the rows that went with a deleted one out of the index. */
const dropDeleted = async (
  c: Context,
  runtime: FeatureRuntime,
  name: string,
) => {
  const db = c.get("db");
  const below = tablesBelow(runtime.feature, name);
  const gone = await Promise.all(
    searchableTables(runtime.feature)
      .filter(table => below.has(table.name))
      .map(
        async table =>
          await db
            .select({
              itemId: core_search_index.itemId,
              itemType: core_search_index.itemType,
            })
            .from(core_search_index)
            .where(
              and(
                eq(
                  core_search_index.itemType,
                  featureItemType(runtime.feature.name, table.name),
                ),
                isGone(db, tableOf(runtime, table.name).pg),
              ),
            ),
      ),
  );
  await Promise.all(
    gone
      .flat()
      .map(async ({ itemId, itemType }) =>
        c.get("search").delete(itemType, itemId),
      ),
  );
};

/** Writes what the index should have of a row now: nothing when it is gone. */
const indexRow = async (
  c: Context,
  runtime: FeatureRuntime,
  name: string,
  id: number,
) => {
  const { pg, table } = tableOf(runtime, name);
  if (!isSearchable(runtime.feature, table)) return;
  const rows = await c.get("db").select().from(pg).where(eq(pg.id, id));
  const [document] = await documentsOf(c, runtime, table, rows);
  if (document) await c.get("search").index(document);
  else {
    await c
      .get("search")
      .delete(featureItemType(runtime.feature.name, name), id);
  }
};

/** Rows of one table that are read and indexed together. */
const BATCH = 100;

/**
 * Indexes again what depends on a row that others may see now and could not
 * before, or the other way round: the posts of a group that turned private.
 */
const indexBelow = async (
  c: Context,
  runtime: FeatureRuntime,
  { name, row }: { name: string; row: AnyFeatureRow },
) => {
  const { feature } = runtime;
  const db = c.get("db");
  const { pg } = tableOf(runtime, name);
  const [now] = await db.select().from(pg).where(eq(pg.id, row.id));
  if (!now) return;
  const idOf = (value: unknown) =>
    typeof value === "object" && value !== null
      ? (value as AnyFeatureRow).id
      : value;
  const changed = Object.keys(now).filter(
    key => key in row && idOf(now[key]) !== idOf(row[key]),
  );
  const affected = searchableTables(feature).filter(
    table =>
      table.name !== name &&
      changed.some(key => decidingKeys(feature, table).get(name)?.has(key)),
  );
  for (const table of affected) {
    const child = tableOf(runtime, table.name).pg;
    const below = idsBelow(runtime, db, table, { id: row.id, name });
    if (!below) continue;
    for (let last = 0; ;) {
      // One batch after another, so that a large group doesn't fill the memory.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const rows = await db
        .select()
        .from(child)
        .where(and(below, gt(child.id, last)))
        .orderBy(asc(child.id))
        .limit(BATCH);
      if (rows.length === 0) break;
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const documents = await documentsOf(c, runtime, table, rows);
      const shown = new Set(documents.map(({ itemId }) => itemId));
      const itemType = featureItemType(feature.name, table.name);
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await Promise.all([
        ...documents.map(async document => c.get("search").index(document)),
        ...rows
          .filter(({ id }) => !shown.has(id as number))
          .map(async ({ id }) =>
            c.get("search").delete(itemType, id as number),
          ),
      ]);
      last = Number(rows.at(-1)?.id);
    }
  }
};

/** The rows of `table` that lead to one of another table, over any reference. */
const idsBelow = (
  runtime: FeatureRuntime,
  db: Context["var"]["db"],
  table: ResolvedFeatureTable,
  target: { id: number; name: string },
  path: readonly string[] = [],
): SQL | undefined => {
  const { pg } = tableOf(runtime, table.name);

  return or(
    ...referencesOf(table).flatMap(({ key, table: name }) => {
      if (name === target.name) return [eq(pg[key], target.id)];
      if (name === table.name || path.includes(name)) return [];
      const parent = tableOf(runtime, name);
      const above = idsBelow(runtime, db, parent.table, target, [
        ...path,
        table.name,
      ]);

      return above
        ? [
            inArray(
              pg[key],
              db.select({ id: parent.pg.id }).from(parent.pg).where(above),
            ),
          ]
        : [];
    }),
  );
};

/** What was done to a row. */
export interface FeatureChange {
  /** The action's name, or what else happened, e.g. `"added"`. */
  action: string;
  isDeleted?: boolean;
  /** The row before the change, its references loaded; a new one has only its id. */
  row: Pick<AnyFeatureRow, "id"> & Record<string, unknown>;
  table: string;
}

/** The row, and the ones its action changed with `also`. */
const changedRows = (
  runtime: FeatureRuntime,
  { action, isDeleted, row, table: name }: FeatureChange,
) => {
  const { table } = tableOf(runtime, name);
  const also =
    !isDeleted && Object.hasOwn(table.actions, action)
      ? (table.actions[action].also ?? {})
      : {};

  return [
    { id: row.id, table: name },
    ...referencesOf(table).flatMap(({ key, table: target }) => {
      const parent = row[key] as AnyFeatureRow | null | undefined;

      return key in also && parent ? [{ id: parent.id, table: target }] : [];
    }),
  ];
};

/**
 * Brings the search index in line with a change that is already saved. Never
 * throws: what fails is in the logs and under AdminCP → Search, and a reindex
 * there repairs it.
 */
export const syncFeatureSearch = async (
  c: Context<EnvVitNode>,
  runtime: FeatureRuntime,
  change: FeatureChange,
): Promise<void> => {
  try {
    await Promise.all(
      changedRows(runtime, change).map(async ({ id, table }) =>
        indexRow(c, runtime, table, id),
      ),
    );
    if (change.isDeleted) await dropDeleted(c, runtime, change.table);
    else if (change.row.createdAt !== undefined) {
      await indexBelow(c, runtime, {
        name: change.table,
        row: change.row as AnyFeatureRow,
      });
    }
  } catch (error) {
    const itemType = featureItemType(runtime.feature.name, change.table);
    const message = `[content-search] ${JSON.stringify({
      contentTypeId: itemType,
      documentId: `${itemType}:${String(change.row.id)}`,
      error: error instanceof Error ? error.message : String(error),
      operation: change.action,
      pluginId: FEATURES_PLUGIN_ID,
    })}`;
    try {
      await c.get("log").error(message);
    } catch {
      // oxlint-disable-next-line no-console
      console.error(`[VitNode] Failed to log: ${message}`);
    }
  }
};

/**
 * Takes the rows that went with an account out of the index, in the
 * transaction that deletes it. A search engine catches up by itself.
 */
export const eraseDeletedFromSearch = async (
  tx: PersonalDataTx,
  { feature, pg }: FeatureRuntime,
): Promise<void> => {
  for (const { name } of searchableTables(feature)) {
    const columns = pg.get(name);
    if (!columns) continue;
    // One connection: a transaction runs its queries one by one anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await tx
      .delete(core_search_index)
      .where(
        and(
          eq(core_search_index.itemType, featureItemType(feature.name, name)),
          isGone(tx, columns),
        ),
      );
  }
};

/** What rebuilds the search index of a feature, one indexer per table. */
export const featureSearchIndexers = (
  runtime: FeatureRuntime,
): SearchIndexer[] =>
  searchableTables(runtime.feature).map(table => {
    const { pg } = tableOf(runtime, table.name);

    return {
      count: async c => {
        const [{ rows }] = await c
          .get("db")
          .select({ rows: count() })
          .from(pg)
          .where(visibleRows(guestScope(runtime, c.get("db")), table.name, pg));

        return rows;
      },
      itemType: featureItemType(runtime.feature.name, table.name),
      load: async (c, offset, limit) => {
        const rows = await c
          .get("db")
          .select()
          .from(pg)
          .orderBy(asc(pg.id))
          .limit(limit)
          .offset(offset);

        return {
          documents: await documentsOf(c, runtime, table, rows),
          itemsRead: rows.length,
        };
      },
    };
  });

const quoted = (value: unknown): string =>
  typeof value === "string"
    ? `'${value.replaceAll("'", "''")}'`
    : value === null || value === undefined
      ? "NULL"
      : JSON.stringify(value);

const sqlCondition = (where: Readonly<Record<string, unknown>>): string =>
  Object.entries(where)
    .map(([key, value]) => `"${key}" IS NOT DISTINCT FROM ${quoted(value)}`)
    .join(" AND ");

/** What {@link visibleRows} says for a guest, written out for a migration. */
const guestCondition = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  path: readonly string[] = [],
): string => {
  const { where } = table.read;

  return [
    sqlCondition(ownValues(where)),
    ...referencesOf(table).flatMap(({ key, table: name }) => {
      const parent = feature.tables.get(name);
      if (!parent) return [];
      const among = (condition: string) =>
        `"${key}" IN (SELECT "id" FROM "${featureTableName(feature.name, name)}" WHERE ${condition})`;
      const nested = where[key];
      const above =
        name === table.name || path.includes(name)
          ? ""
          : guestCondition(feature, parent, [...path, table.name]);

      return [
        ...(typeof nested === "object" && nested !== null
          ? [among(sqlCondition(nested as Record<string, unknown>))]
          : []),
        ...(above === "" ? [] : [`("${key}" IS NULL OR ${among(above)})`]),
      ];
    }),
  ]
    .filter(condition => condition !== "")
    .join(" AND ");
};

/**
 * The SQL that indexes a table's starting rows, which no request adds: it runs
 * right after their `INSERT`, once. `null` for a table search leaves out.
 */
export const seedSearchStatement = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
): null | string => {
  const columns = searchColumnsOf(table);
  if (!columns || !isSearchable(feature, table)) return null;
  const itemType = quoted(featureItemType(feature.name, table.name));
  const place = placeOf(feature, table);
  const shown = guestCondition(feature, table);
  const values = {
    authorIds: `array_remove(ARRAY["userId"], NULL)`,
    content:
      columns.content.length === 0
        ? "''"
        : `concat_ws(E'\\n', ${columns.content.map(key => `"${key}"`).join(", ")})`,
    createdAt: `"createdAt" AT TIME ZONE 'UTC'`,
    itemId: `"id"::text`,
    itemType,
    pluginId: quoted(FEATURES_PLUGIN_ID),
    title: columns.isNamed
      ? `"${columns.title}"`
      : `COALESCE(NULLIF(left("${columns.title}", ${String(EXCERPT_LENGTH)}), ''), '#' || "id")`,
    url:
      place.rows !== null
        ? `${quoted(place.rows)} || "id"`
        : place.pages.length === 0
          ? quoted(place.main)
          : `CASE ${place.pages.map(({ url, where }) => `WHEN ${sqlCondition(where) || "true"} THEN ${quoted(url)}`).join(" ")} ELSE ${quoted(place.main)} END`,
  };

  return [
    // What a table of the same name left behind.
    `DELETE FROM "core_search_index" WHERE "itemType" = ${itemType};`,
    `INSERT INTO "core_search_index" (${Object.keys(values)
      .map(key => `"${key}"`)
      .join(", ")}) SELECT ${Object.values(values).join(
      ", ",
    )} FROM "${featureTableName(feature.name, table.name)}"${shown === "" ? "" : ` WHERE ${shown}`};`,
  ].join("\n--> statement-breakpoint\n");
};
