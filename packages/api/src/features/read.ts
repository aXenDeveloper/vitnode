import type { SQL } from "drizzle-orm";

import {
  and,
  asc,
  avg,
  count,
  desc,
  eq,
  getTableName,
  ilike,
  inArray,
  not,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { RefWhere } from "./columns";
import type { FeatureScope } from "./context";
import type {
  AnyFeatureRow,
  ResolvedFeature,
  ResolvedFeatureTable,
} from "./define";
import type { FeaturePgTable } from "./tables";

import { maxRowsOf, needsMessage, ownedAmong, placesTaken } from "./claims";
import {
  ALREADY_DONE,
  createRefusalOf,
  FeatureError,
  hasEnded,
  isAvailable,
  mayBeAmong,
  refusalOf,
  signedIn,
  tableOf,
  toFeatureRow,
  isForPeople,
  visibleRows,
  withReferences,
} from "./context";
import { childrenOf, defaultsOf, isCreateField, referencesOf } from "./define";
import { personColumnOf } from "./people";
import { withPictures } from "./pictures";
import { slotOf } from "./slots";
import { liveRows } from "./tables";
import { timeCondition } from "./time-condition";
import { isWhen } from "./times";

const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
/** How many of a row's own rows come with it, the newest. */
const EMBEDDED_ROWS = 50;
/** And how many of theirs, which mostly matter as a count. */
const NESTED_ROWS = 10;
/** A row comes with its rows, and with theirs: ideas, comments, likes. */
const EMBED_DEPTH = 2;

/** The rows that refer to a row, as they come with it. */
export interface FeatureChildren<Row = AnyFeatureRow> {
  /** The mean of their `rating()`, `null` without one or before the first. */
  average: null | number;
  /** Whether the viewer may add one now. */
  can: boolean;
  /** How many there are, `items` being the newest 50, or 10 of a row's rows' rows. */
  count: number;
  /** Whether `max` is reached. */
  full: boolean;
  items: Row[];
  /** How many fit, `null` for no limit. */
  max: null | number;
  /** How many places are taken: as many as rows, or what their `count` adds up to. */
  taken: number;
  /** The id of the viewer's own newest row here. */
  mine: null | number;
  /** Why `can` is false, when a condition or `where` says so. */
  why: null | string;
  /** Whether the row takes no more of them, by the `where` of their `ref`. */
  closed: boolean;
}

/** What the viewer may do with a row: `update`, `remove` and every action. */
export type FeatureRights = Record<string, boolean>;

const rightsOf = (
  scope: FeatureScope,
  table: ResolvedFeatureTable,
  row: AnyFeatureRow,
): FeatureRights =>
  Object.fromEntries(
    Object.entries({
      ...table.actions,
      remove: table.remove,
      update: table.update,
    }).map(([name, rule]) => [
      name,
      refusalOf(scope, table.name, rule, row) === null,
    ]),
  );

/** Whether adding a row needs nothing but its parent, like a vote or a place. */
const isToggle = (table: ResolvedFeatureTable, parentKey: string): boolean =>
  Object.entries(table.columns).every(
    ([key, column]) => key === parentKey || !isCreateField(table, key, column),
  );

/** The column of a table that holds stars, if it has one. */
const ratingKeyOf = (table: ResolvedFeatureTable): string | undefined =>
  Object.keys(table.columns).find(key => table.columns[key].kind === "rating");

interface Totals {
  average: null | number;
  count: number;
  taken: number;
}

const totalsByParent = async (
  scope: FeatureScope,
  name: string,
  key: string,
  where: SQL | undefined,
): Promise<Map<unknown, Totals>> => {
  const { pg, table } = tableOf(scope, name);
  const stars = ratingKeyOf(table);
  const rows = await scope.db
    .select({
      average: stars === undefined ? sql<null>`null` : avg(pg[stars]),
      count: count(),
      parent: pg[key],
      taken: placesTaken(scope, name, table.columns[key]),
    })
    .from(pg)
    .where(where)
    .groupBy(pg[key]);

  return new Map(
    rows.map(row => [
      row.parent,
      {
        average: row.average === null ? null : Number(row.average),
        count: row.count,
        taken: row.taken,
      },
    ]),
  );
};

/** What a name in `order` sorts a table's rows by, as SQL over `pg` itself. */
const orderValue = (
  scope: FeatureScope,
  name: string,
  by: string,
): { counted: boolean; value: SQL } => {
  const { pg } = tableOf(scope, name);
  const child = childrenOf(scope.feature, name).find(
    entry => entry.table.name === by,
  );
  if (!child) {
    return {
      counted: false,
      value: sql`${by === "createdAt" ? pg.id : pg[by]}`,
    };
  }
  const stars = ratingKeyOf(child.table);
  const rows = sql.identifier("ranked_by");
  // Names spelled out: a column inside a raw subquery loses its table.
  const total =
    stars === undefined
      ? sql`count(*)`
      : sql`avg(${rows}.${sql.identifier(stars)})`;

  return {
    counted: stars === undefined,
    value: sql`(select ${total} from ${tableOf(scope, by).pg} as ${rows} where ${rows}.${sql.identifier(child.key)} = ${sql.identifier(getTableName(pg))}."id")`,
  };
};

const orderOf = (
  scope: FeatureScope,
  name: string,
  sort = tableOf(scope, name).table.sorts[0],
): SQL[] => {
  const { pg } = tableOf(scope, name);
  const by = sort.replace(/^-/, "");
  const descending = sort.startsWith("-");
  if (by === "createdAt") return [descending ? desc(pg.id) : asc(pg.id)];
  if (by === slotOf(tableOf(scope, name).table)?.key) {
    // The next appointment first, and what is over after those to come.
    const ahead = sql`${pg[by]} >= now()`;

    return [
      sql`${ahead} desc`,
      sql`case when ${ahead} then ${pg[by]} end asc nulls last`,
      sql`${pg[by]} desc`,
    ];
  }
  const { value } = orderValue(scope, name, by);

  return [
    sql`${value} ${sql.raw(descending ? "desc" : "asc")} nulls last`,
    desc(pg.id),
  ];
};

/**
 * The first rows of each parent in the table's own order; without one the
 * newest, oldest first, as a conversation reads.
 */
const topPerParent = async (
  scope: FeatureScope,
  name: string,
  key: string,
  where: SQL | undefined,
  limit: number,
): Promise<AnyFeatureRow[]> => {
  const { pg, table } = tableOf(scope, name);
  const isConversation = !table.ordered || table.sorts[0] === "createdAt";
  const order = isConversation ? [desc(pg.id)] : orderOf(scope, name);
  const ranked = scope.db
    .select({
      id: pg.id,
      position:
        sql<number>`row_number() over (partition by ${pg[key]} order by ${sql.join(order, sql`, `)})`.as(
          "position",
        ),
    })
    .from(pg)
    .where(where)
    .as("ranked");
  const rows = await scope.db
    .select()
    .from(pg)
    .where(
      inArray(
        pg.id,
        scope.db
          .select({ id: ranked.id })
          .from(ranked)
          .where(sql`${ranked.position} <= ${limit}`),
      ),
    )
    .orderBy(...(isConversation ? [asc(pg.id)] : order));

  return rows.map(toFeatureRow);
};

/**
 * With `oncePerUser: "contest"`: the contests the viewer has a row in already,
 * by the parents that belong to them.
 */
const usedUp = async (
  scope: FeatureScope,
  { column, key, table }: ReturnType<typeof childrenOf>[number],
  parents: readonly AnyFeatureRow[],
): Promise<(parent: AnyFeatureRow) => boolean> => {
  const shared = column.oncePerUser;
  if (!scope.viewer || typeof shared !== "string") return () => false;
  const { pg } = tableOf(scope, table.name);
  const parentPg = alias(
    tableOf(scope, column.table ?? "").pg,
    "chosen",
  ) as FeaturePgTable;
  const used = await scope.db
    .selectDistinct({ id: parentPg[shared] })
    .from(pg)
    .innerJoin(parentPg, eq(pg[key], parentPg.id))
    .where(
      and(
        eq(pg.userId, scope.viewer.id),
        inArray(
          parentPg[shared],
          parents.map(parent => parent[shared]),
        ),
      ),
    );
  const ids = new Set<unknown>(used.map(({ id }) => id));

  return parent => ids.has(parent[shared]);
};

const childrenByParent = async (
  scope: FeatureScope,
  { column, key, table }: ReturnType<typeof childrenOf>[number],
  parents: readonly AnyFeatureRow[],
  parentTable: string,
  depth: number,
): Promise<Map<number, FeatureChildren>> => {
  const { pg } = tableOf(scope, table.name);
  const { viewer } = scope;
  const shared = typeof column.oncePerUser === "string";
  // Whoever adds somebody else is not in it themselves.
  const person = personColumnOf(table);
  // A cancelled booking takes no place, and can be made again.
  const live = liveRows(table, pg);
  const ofParents = inArray(
    pg[key],
    parents.map(parent => parent.id),
  );
  const visible = and(ofParents, visibleRows(scope, table.name, pg));
  const [totals, items, mine, isUsedUp, owned] = await Promise.all([
    // The places left are everyone's business, whoever took them is not.
    totalsByParent(
      scope,
      table.name,
      key,
      column.maxRows === undefined ? visible : and(ofParents, live),
    ),
    topPerParent(
      scope,
      table.name,
      key,
      visible,
      depth === EMBED_DEPTH - 1 ? EMBEDDED_ROWS : NESTED_ROWS,
    ),
    viewer
      ? scope.db
          .select({ id: pg.id, parent: pg[key] })
          .from(pg)
          .where(and(ofParents, live, eq(pg[person ?? "userId"], viewer.id)))
          .orderBy(asc(pg.id))
      : [],
    usedUp(scope, { column, key, table }, parents),
    ownedAmong(
      scope,
      column,
      parents.map(({ id }) => id),
    ),
  ]);
  const mineByParent = new Map<unknown, number>(
    mine.map(row => [row.parent, row.id] as const),
  );
  const embedded = await embedRows(scope, table.name, items, {
    depth,
    known: { [parentTable]: parents },
  });
  const byParent = Map.groupBy(embedded, ({ parentIds }) => parentIds[key]);

  return new Map(
    parents.map(parent => {
      const max = maxRowsOf(column.maxRows, parent);
      const {
        average,
        count: rows,
        taken,
      } = totals.get(parent.id) ?? { average: null, count: 0, taken: 0 };
      const mineId = mineByParent.get(parent.id) ?? null;
      const full = max !== null && taken >= max;
      const isOpen =
        isAvailable(column, parent) && !hasEnded(scope, column, parent);
      const isLacking =
        viewer !== null && column.needs !== undefined && !owned.has(parent.id);
      const isTheirs = viewer !== null && parent.userId === viewer.id;
      const isOwn =
        column.own === true
          ? viewer?.staff === true || isTheirs
          : column.own === undefined || !isTheirs;
      const isDone = shared
        ? isUsedUp(parent)
        : column.oncePerUser === true &&
          person === undefined &&
          mineId !== null;
      // Refused ahead of time unless it depends on what the form asks for.
      const refusal = createRefusalOf(
        scope,
        table.name,
        { [key]: parent },
        isToggle(table, key) ? defaultsOf(table) : undefined,
      );

      return [
        parent.id,
        {
          average,
          closed: !isOpen,
          can:
            isOpen &&
            isOwn &&
            !isLacking &&
            refusal === null &&
            !full &&
            !isDone,
          count: rows,
          full,
          items: (byParent.get(parent.id) ?? [])
            // The page has the parent: it holds these rows.
            .map(({ row: { [key]: _parent, ...row } }) => row as AnyFeatureRow),
          max,
          mine: mineId,
          taken,
          why:
            !isOpen || !isOwn
              ? null
              : isLacking
                ? needsMessage(column.needs?.in ?? "")
                : refusal?.status === 409
                  ? refusal.message
                  : shared && isDone && mineId === null
                    ? ALREADY_DONE
                    : null,
        },
      ];
    }),
  );
};

/** A row ready for the page, and the ids its references had. */
interface EmbeddedRow {
  parentIds: Record<string, unknown>;
  row: AnyFeatureRow;
}

/**
 * Takes out what a row says about another one that the viewer may not see, such
 * as a hidden comment that was answered. Authors keep seeing what theirs refers
 * to, except what only some people read and they no longer belong to. For
 * everybody else, parents in other tables are visible with the row.
 */
const hiddenReferences = async (
  scope: FeatureScope,
  name: string,
  rows: readonly AnyFeatureRow[],
): Promise<(row: AnyFeatureRow) => Record<string, null>> => {
  const { viewer } = scope;
  if (viewer?.staff) return () => ({});
  const isTheirs = (row: AnyFeatureRow) =>
    viewer !== null && row.userId === viewer.id;
  const parentOf = (row: AnyFeatureRow, key: string) =>
    (row[key] as AnyFeatureRow | null)?.id;
  const hidden = await Promise.all(
    referencesOf(tableOf(scope, name).table).map(
      async ({ key, table: target }) => {
        const isStrict = isForPeople(scope.feature, target);
        const isJudged = (row: AnyFeatureRow) =>
          isTheirs(row) ? isStrict : target === name;
        const ids = [
          ...new Set(
            rows.flatMap(row =>
              isJudged(row) ? (parentOf(row, key) ?? []) : [],
            ),
          ),
        ];
        const { pg } = tableOf(scope, target);
        const where = visibleRows(scope, target, pg);
        const visible = new Set<unknown>(
          where && ids.length > 0
            ? (
                await scope.db
                  .select({ id: pg.id })
                  .from(pg)
                  .where(and(inArray(pg.id, ids), where))
              ).map(({ id }) => id)
            : ids,
        );

        return { isJudged, key, visible };
      },
    ),
  );

  return row =>
    Object.fromEntries(
      hidden.flatMap(({ isJudged, key, visible }) => {
        const id = parentOf(row, key);

        return !isJudged(row) || id === undefined || visible.has(id)
          ? []
          : [[key, null]];
      }),
    );
};

/** The tables that name a winner among the rows of `name`. */
export const winnersAmong = (
  feature: ResolvedFeature,
  name: string,
): { key: string; when: Record<string, unknown> }[] =>
  [...feature.tables.values()].flatMap(parent => {
    const key = childrenOf(feature, parent.name).find(
      child => child.table.name === name,
    )?.key;

    return parent.winner?.of === name && key !== undefined
      ? [{ key, when: parent.winner.when }]
      : [];
  });

/**
 * Which of `rows`, their references loaded, won in a parent that has a winner
 * by now: the first by the table's order, and every other just as good.
 * `null` for a table nobody wins in.
 */
const winnerIds = async (
  scope: FeatureScope,
  name: string,
  rows: readonly AnyFeatureRow[],
): Promise<null | Set<unknown>> => {
  const contests = winnersAmong(scope.feature, name);
  if (contests.length === 0) return null;
  const { pg, table } = tableOf(scope, name);
  const { by, descending } = table.order;
  const { counted, value } = orderValue(scope, name, by);

  const found = await Promise.all(
    contests.map(async ({ key, when }) => {
      const decided = rows.flatMap(row => {
        const parent = row[key] as AnyFeatureRow | null;

        return parent && isAvailable({ where: when as RefWhere }, parent)
          ? [parent.id]
          : [];
      });
      if (decided.length === 0) return [];
      const ranked = scope.db
        .select({
          id: pg.id,
          place:
            sql<number>`rank() over (partition by ${pg[key]} order by ${value} ${sql.raw(descending ? "desc" : "asc")} nulls last)`.as(
              "place",
            ),
          value: sql`${value}`.as("value"),
        })
        .from(pg)
        .where(
          and(
            inArray(pg[key], [...new Set(decided)]),
            visibleRows(scope, name, pg),
          ),
        )
        .as("ranked");

      return await scope.db
        .select({ id: ranked.id })
        .from(ranked)
        .where(
          and(
            sql`${ranked.place} = 1`,
            counted
              ? sql`${ranked.value} > 0`
              : sql`${ranked.value} is not null`,
          ),
        );
    }),
  );

  return new Set(found.flat().map(({ id }) => id));
};

const embedRows = async (
  scope: FeatureScope,
  name: string,
  rows: readonly AnyFeatureRow[],
  {
    depth,
    known,
  }: {
    depth: number;
    known?: Record<string, readonly AnyFeatureRow[]>;
  },
): Promise<EmbeddedRow[]> => {
  if (rows.length === 0) return [];
  const { table } = tableOf(scope, name);
  const children = Promise.all(
    (depth === 0 ? [] : childrenOf(scope.feature, name)).map(
      async child =>
        [
          child.table.name,
          await childrenByParent(scope, child, rows, name, depth - 1),
        ] as const,
    ),
  );
  const [referenced, embedded] = await Promise.all([
    withReferences(scope, name, rows, { known }),
    children,
  ]);
  const [hidden, winners] = await Promise.all([
    hiddenReferences(scope, name, referenced),
    winnerIds(scope, name, referenced),
  ]);

  return referenced.map((row, index) => ({
    parentIds: rows[index] ?? {},
    row: {
      ...row,
      ...hidden(row),
      can: rightsOf(scope, table, row),
      ...(winners ? { isWinner: winners.has(row.id) } : {}),
      ...Object.fromEntries(
        embedded.map(([child, byParent]) => [child, byParent.get(row.id)]),
      ),
    },
  }));
};

/** The largest `integer` of Postgres. */
const MAX_INTEGER = 2_147_483_647;

const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

const escapeLike = (value: string): string =>
  value.replaceAll(/[\\%_]/g, "\\$&");

/** What `page` asks for: `main` leaves out what the feature's other pages show. */
const pageFilterOf = (
  scope: FeatureScope,
  name: string,
  page: string,
): SQL | undefined => {
  const { pg, table } = tableOf(scope, name);
  const pages = scope.feature.pages.filter(entry => entry.table === name);
  // An optional column may be empty, which `=` would not count either way.
  const shownOn = ({ where }: (typeof pages)[number]) =>
    and(
      ...Object.entries(where).map(([key, value]) =>
        isWhen(table.columns[key], value)
          ? sql`coalesce(${timeCondition(pg[key], table.columns[key], value, scope.timeZone)}, false)`
          : sql`${pg[key]} is not distinct from ${value}`,
      ),
    );
  const onNoOther = and(
    ...pages.flatMap(entry => {
      const shown = shownOn(entry);

      return shown ? [not(shown)] : [];
    }),
  );
  if (page === "main") {
    // A page without `where` has the rest of the table.
    return pages.some(({ where }) => Object.keys(where).length === 0)
      ? sql`false`
      : onNoOther;
  }
  const found = pages.find(entry => entry.name === page);
  if (!found) {
    throw new FeatureError(400, `${name} has no page "${page}".`, "page");
  }

  return shownOn(found) ?? onNoOther;
};

/** What a list may be narrowed by, from the query string. */
const filterOf = (
  scope: FeatureScope,
  name: string,
  query: Readonly<Record<string, string>>,
): (SQL | undefined)[] => {
  const { pg, table } = tableOf(scope, name);

  return Object.entries(query).map(([key, value]) => {
    if (["limit", "offset", "sort"].includes(key) || value === "") {
      return undefined;
    }
    if (
      key === "page" &&
      (!(key in table.columns) ||
        scope.feature.pages.some(entry => entry.table === name))
    ) {
      return pageFilterOf(scope, name, value);
    }
    if (key === "search") {
      const texts = Object.entries(table.columns).filter(
        ([, column]) => column.kind === "text",
      );

      return or(
        ...texts.map(([text]) => ilike(pg[text], `%${escapeLike(value)}%`)),
      );
    }
    if (key === "mine") {
      const { viewer } = scope;
      const people = Object.keys(table.columns).filter(
        column => table.columns[column].kind === "member",
      );

      return viewer
        ? or(...["userId", ...people].map(person => eq(pg[person], viewer.id)))
        : sql`false`;
    }
    const kind = key === "id" ? "int" : table.columns[key]?.kind;
    switch (kind) {
      case "choice":
        return eq(pg[key], value);
      case "date":
      case "datetime":
        if (!isWhen(table.columns[key], value) && !isDay(value)) {
          throw new FeatureError(
            400,
            `${key} must be a date, upcoming or past.`,
            key,
          );
        }

        return timeCondition(
          pg[key],
          table.columns[key],
          value,
          scope.timeZone,
        );
      case "flag":
        return eq(pg[key], value === "true");
      case "int":
      case "member":
      case "ref": {
        const id = Number(value);
        if (!Number.isInteger(id) || Math.abs(id) > MAX_INTEGER) {
          throw new FeatureError(400, `${key} must be a whole number.`, key);
        }

        return eq(pg[key], id);
      }
      case "cart":
      case "number":
      case "text":
      case undefined:
        throw new FeatureError(
          400,
          `Can’t filter ${name} by "${key}". Use search, mine, id, or one of: ${Object.entries(
            table.columns,
          )
            .filter(
              ([, column]) =>
                !["cart", "image", "number", "text"].includes(column.kind),
            )
            .map(([column]) => column)
            .join(", ")}.`,
          key,
        );
    }
  });
};

const pageNumber = (value: string | undefined, fallback: number): number => {
  const number = Number(value ?? fallback);

  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
};

/** The next one first in a list of a day or of what is upcoming, the last in one of the past. */
const soonestFirst = (
  scope: FeatureScope,
  name: string,
  query: Readonly<Record<string, string>>,
): string | undefined => {
  const { columns } = tableOf(scope, name).table;
  const page = scope.feature.pages.find(
    entry => entry.table === name && entry.name === query.page,
  );
  const [key, when] =
    Object.entries({ ...page?.where, ...query }).find(
      ([key, value]) =>
        isWhen(columns[key], value) || columns[key]?.kind === "datetime",
    ) ?? [];

  return key === undefined ? undefined : when === "past" ? `-${key}` : key;
};

/** One page of a table's rows, as the viewer may see them. */
export const listFeatureRows = async (
  scope: FeatureScope,
  name: string,
  query: Readonly<Record<string, string>>,
): Promise<{ hasMore: boolean; rows: AnyFeatureRow[] }> => {
  const { pg, table } = tableOf(scope, name);
  const sort = query.sort
    ? query.sort
    : (soonestFirst(scope, name, query) ?? table.sorts[0]);
  if (query.sort && !table.sorts.includes(sort)) {
    throw new FeatureError(
      400,
      `Can’t sort ${name} by "${sort}". Use one of: ${table.sorts.join(", ")}.`,
      "sort",
    );
  }
  const limit = Math.min(
    Math.max(pageNumber(query.limit, PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const found = await scope.db
    .select()
    .from(pg)
    .where(and(visibleRows(scope, name, pg), ...filterOf(scope, name, query)))
    .orderBy(...orderOf(scope, name, sort))
    .limit(limit + 1)
    .offset(pageNumber(query.offset, 0));

  const embedded = await embedRows(
    scope,
    name,
    found.slice(0, limit).map(toFeatureRow),
    { depth: EMBED_DEPTH },
  );

  return {
    hasMore: found.length > limit,
    rows: await withPictures(
      scope,
      name,
      embedded.map(({ row }) => row),
    ),
  };
};

/** Whether the viewer may add a row without a parent to start from. */
export const mayCreate = (scope: FeatureScope, name: string): boolean => {
  const { create, guests } = tableOf(scope, name).table;
  if (!scope.viewer) return guests;

  return (
    scope.viewer.staff || create.by !== "staff" || mayBeAmong(scope, create)
  );
};

/**
 * Refuses who has no form with a `member()` column to fill in: finding members
 * by name is for choosing one, not for going through all of them.
 */
export const assertChooses = (scope: FeatureScope, name: string): void => {
  const { update } = tableOf(scope, name).table;
  signedIn(scope);
  if (
    mayCreate(scope, name) ||
    update.by !== "staff" ||
    mayBeAmong(scope, update)
  ) {
    return;
  }
  throw new FeatureError(403, "You can’t do this.");
};

type Lists = [name: string, rows: AnyFeatureRow[]][];

/** The lists of other rows a row came with, by table. */
const childLists = (row: AnyFeatureRow): Lists =>
  Object.entries(row).flatMap(([name, value]) =>
    typeof value === "object" && value !== null && "items" in value
      ? [[name, (value as FeatureChildren).items] as const]
      : [],
  ) as Lists;

/** The columns of a table that hold a member, and those that hold another row. */
const personKeys = (feature: ResolvedFeature, name: string): string[] =>
  Object.entries(feature.tables.get(name)?.columns ?? {}).flatMap(
    ([key, { kind }]) => (kind === "member" ? [key] : []),
  );

/** A row, and the rows it points at, each with its table. */
const withParents = (
  feature: ResolvedFeature,
  name: string,
  row: AnyFeatureRow,
): Lists => {
  const table = feature.tables.get(name);

  return [
    [name, [row]],
    ...(table ? referencesOf(table) : []).flatMap(
      ({ key, table: target }): Lists => {
        const parent = row[key];

        return typeof parent === "object" && parent !== null
          ? [[target, [parent as AnyFeatureRow]]]
          : [];
      },
    ),
  ];
};

/** Every member id in the rows, and in the rows that come with them. */
export const memberIds = (
  feature: ResolvedFeature,
  name: string,
  rows: readonly AnyFeatureRow[],
): unknown[] =>
  rows.flatMap(row => [
    row.userId,
    ...withParents(feature, name, row).flatMap(([table, [found]]) =>
      personKeys(feature, table).map(key => found[key]),
    ),
    ...childLists(row).flatMap(([child, items]) =>
      memberIds(feature, child, items),
    ),
  ]);

/**
 * Puts who added each row on it, as `user`, and who its `member()` columns
 * name in place of their ids.
 */
export const withPeople = <Person>(
  feature: ResolvedFeature,
  name: string,
  rows: readonly AnyFeatureRow[],
  people: ReadonlyMap<number, Person>,
): AnyFeatureRow[] => {
  const personOf = (id: unknown) => people.get(id as number) ?? null;
  const named = (table: string, row: AnyFeatureRow) => ({
    ...row,
    ...Object.fromEntries(
      personKeys(feature, table).map(key => [key, personOf(row[key])]),
    ),
  });

  return rows.map(row => {
    const table = feature.tables.get(name);

    return {
      ...named(name, row),
      ...Object.fromEntries(
        (table ? referencesOf(table) : []).flatMap(({ key, table: target }) => {
          const parent = row[key];

          return typeof parent === "object" && parent !== null
            ? [[key, named(target, parent as AnyFeatureRow)]]
            : [];
        }),
      ),
      ...Object.fromEntries(
        childLists(row).map(([child, items]) => [
          child,
          {
            ...(row[child] as FeatureChildren),
            items: withPeople(feature, child, items, people),
          },
        ]),
      ),
      createdAt: row.createdAt,
      id: row.id,
      user: personOf(row.userId),
      userId: row.userId,
    };
  });
};
