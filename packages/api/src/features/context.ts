import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { PersonalDataTx } from "@/lib/personal-data";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { checkStaffPermission } from "@/lib/check-staff-permission";
import { storageUrlOf } from "@/lib/storage-url";

import type { ColumnSpec } from "./columns";
import type {
  AnyFeatureRow,
  ResolvedFeature,
  ResolvedFeatureTable,
  ResolvedPeople,
  ResolvedReader,
  ResolvedRule,
} from "./define";
import type { PeopleSource } from "./people";
import type { FeaturePgTable } from "./tables";

import { defaultsOf, isCreateField, referencesOf } from "./define";
import { peopleSources, personColumnOf, sourceKey } from "./people";
import { FEATURE_PERMISSION, FEATURES_PLUGIN_ID } from "./plugin-id";
import { todayIn } from "./schema";
import { UNAVAILABLE } from "./steps";
import { liveRows } from "./tables";

export type FeatureDb = EnvVitNode["Variables"]["db"] | PersonalDataTx;

export interface FeatureViewer {
  id: number;
  name: string;
  staff: boolean;
}

/** A refusal with the sentence the member reads. */
export class FeatureError extends Error {
  readonly field: string | undefined;
  readonly status: 400 | 401 | 403 | 404 | 409;

  constructor(status: FeatureError["status"], message: string, field?: string) {
    super(message);
    this.field = field;
    this.status = status;
  }
}

/** A feature as the API serves it. */
export interface FeatureRuntime {
  feature: ResolvedFeature;
  pg: ReadonlyMap<string, FeaturePgTable>;
  timeZone: string;
}

/**
 * What the viewer belongs to, by the table that says so: their own rows there,
 * with the ids they refer to.
 */
export type Belongings = ReadonlyMap<
  string,
  readonly Readonly<Record<string, unknown>>[]
>;

/** One request to a feature: what it is, who asks, and the connection to use. */
export interface FeatureScope extends FeatureRuntime {
  /** Left out for guests and staff, whom no rule asks. */
  belongs?: Belongings;
  db: FeatureDb;
  /** The public address of a stored file, `null` without a storage. */
  fileUrl: (key: string) => null | string;
  today: string;
  /** Rows an action's `also` changed, for what happens after the request. */
  touched?: { id: number; table: string }[];
  viewer: FeatureViewer | null;
}

const mapEntry = <Value>(
  map: ReadonlyMap<string, Value>,
  name: string,
): Value => {
  const value = map.get(name);
  // `resolveFeature` checked every name a declaration uses.
  if (value === undefined) throw new Error(`Unknown feature table "${name}".`);

  return value;
};

/**
 * The viewer's approved rows in every table a rule names. Whoever started what
 * such a table is about belongs to it too: the founder of a group.
 */
export const loadBelongings = async (
  runtime: FeatureRuntime,
  db: FeatureDb,
  userId: number,
): Promise<Belongings> =>
  new Map(
    await Promise.all(
      peopleSources(runtime.feature).map(async source => {
        const table = mapEntry(runtime.feature.tables, source.table);
        const pg = mapEntry(runtime.pg, table.name);
        const references = referencesOf(table);
        const approved = Object.entries(table.columns).flatMap(
          ([key, { decision, steps = [] }]) =>
            decision ? [eq(pg[key], steps[1])] : [],
        );
        const own = db
          .select({
            id: pg.id,
            ...Object.fromEntries(references.map(({ key }) => [key, pg[key]])),
          })
          .from(pg)
          .where(
            and(
              eq(
                pg[source.column ?? personColumnOf(table) ?? "userId"],
                userId,
              ),
              liveRows(table, pg),
              ...approved,
            ),
          );
        const key = sourceKey(source);
        // Who a column names is that, and nobody else.
        if (source.column !== undefined) return [key, await own] as const;
        const started = references
          .filter(
            ({ table: target }) =>
              target !== table.name &&
              mapEntry(runtime.feature.tables, target).create.by === "member",
          )
          .map(async ({ key, table: target }) => {
            const parent = mapEntry(runtime.pg, target);
            const rows = await db
              .select({ id: parent.id })
              .from(parent)
              .where(eq(parent.userId, userId));

            return rows.map(({ id }) => ({ [key]: id }));
          });

        return [
          key,
          [...(await own), ...(await Promise.all(started)).flat()],
        ] as const;
      }),
    ),
  );

export const createScope = async (
  c: Context,
  runtime: FeatureRuntime,
): Promise<FeatureScope> => {
  // Set below `/admin/` only, where the AdminCP asks.
  const admin = c.get("admin")?.user;
  const user = admin ?? c.get("user");
  const db = c.get("db");
  const viewer = user
    ? {
        id: user.id,
        name: user.name,
        staff: await checkStaffPermission(c, {
          module: runtime.feature.name,
          permission: FEATURE_PERMISSION,
          plugin: FEATURES_PLUGIN_ID,
          type: admin ? "admin" : "moderator",
        }),
      }
    : null;

  return {
    ...runtime,
    ...(viewer && !viewer.staff
      ? { belongs: await loadBelongings(runtime, db, viewer.id) }
      : {}),
    db,
    fileUrl: key => storageUrlOf(c, key),
    today: todayIn(runtime.timeZone),
    viewer,
  };
};

export const tableOf = (
  { feature, pg }: FeatureRuntime,
  name: string,
): { pg: FeaturePgTable; table: ResolvedFeatureTable } => ({
  pg: mapEntry(pg, name),
  table: mapEntry(feature.tables, name),
});

const NOTHING = sql`false`;

/** The ids of what the viewer belongs to, as one of the people of a rule. */
const belongingIds = (
  { belongs }: Pick<FeatureScope, "belongs">,
  { of = "id", ...source }: PeopleSource,
): number[] => [
  ...new Set(
    (belongs?.get(sourceKey(source)) ?? []).flatMap(row => {
      const id = row[of];

      return typeof id === "number" ? [id] : [];
    }),
  ),
];

const isOnlyFor = ({ read }: Pick<ResolvedFeatureTable, "read">): boolean => {
  const readers = [read, ...read.others];

  return (
    readers.some(({ people }) => people.length > 0) &&
    !readers.some(({ by }) => by === "owner")
  );
};

/**
 * Whether only the people a rule names read a table or one it belongs to, such
 * as the posts of a private group. Somebody who leaves them reads it no more,
 * whatever they wrote below it.
 */
export const isForPeople = (
  feature: ResolvedFeature,
  name: string,
  path: readonly string[] = [],
): boolean => {
  const table = feature.tables.get(name);
  if (!table || path.includes(name)) return false;

  return (
    isOnlyFor(table) ||
    referencesOf(table).some(reference =>
      isForPeople(feature, reference.table, [...path, name]),
    )
  );
};

/**
 * The rows the viewer may see, as a condition on `pg`; `undefined` when they
 * may see all. A row that refers to another needs that one to be visible too,
 * except for its own author: an order still shows after its product is hidden.
 * Having written the other one is not enough where only named people read it.
 */
export const visibleRows = (
  scope: FeatureScope,
  name: string,
  pg: FeaturePgTable,
  path: readonly string[] = [],
): SQL | undefined => {
  const { db, viewer } = scope;
  if (viewer?.staff) return undefined;

  const { table } = tableOf(scope, name);
  const mine =
    viewer && (path.length === 0 || !isOnlyFor(table))
      ? eq(pg.userId, viewer.id)
      : NOTHING;
  const references = referencesOf(table);
  // A table that refers to itself is judged by its own rule.
  const parents = references.filter(
    reference => reference.table !== name && !path.includes(reference.table),
  );
  const parentRow = (
    { key, table: target }: (typeof references)[number],
    condition: (parent: FeaturePgTable) => SQL | undefined,
  ) => {
    const parent = alias(
      tableOf(scope, target).pg,
      `${target}_${String(path.length)}`,
    ) as FeaturePgTable;

    return inArray(
      pg[key],
      db.select({ id: parent.id }).from(parent).where(condition(parent)),
    );
  };
  /** A condition on the row at the end of `at`. */
  const reached = (
    at: readonly string[],
    condition: (row: FeaturePgTable) => SQL,
    row = pg,
    from = name,
  ): SQL => {
    const [key, ...rest] = at;
    const reference = referencesOf(tableOf(scope, from).table).find(
      entry => entry.key === key,
    );
    if (!reference) return condition(row);
    const parent = alias(
      tableOf(scope, reference.table).pg,
      `${reference.table}_of_${from}`,
    ) as FeaturePgTable;

    return inArray(
      row[key],
      db
        .select({ id: parent.id })
        .from(parent)
        .where(reached(rest, condition, parent, reference.table)),
    );
  };

  const isOne = (person: ResolvedPeople): SQL => {
    if (!viewer) return NOTHING;
    if (person.kind === "column") {
      return eq(pg[person.key], viewer.id);
    }
    if (person.at === null) {
      return scope.belongs?.get(sourceKey(person))?.length
        ? sql`true`
        : NOTHING;
    }
    const ids = belongingIds(scope, person);
    if (ids.length === 0) return NOTHING;
    const last = person.at.at(-1);

    // The reference itself says it, without the row it points at.
    return last === undefined
      ? inArray(pg.id, ids)
      : reached(person.at.slice(0, -1), row => inArray(row[last], ids));
  };
  /** The rows one part of `read` shows, `null` for none but one's own. */
  const shownBy = ({
    by,
    people,
    where,
  }: ResolvedReader): null | SQL | undefined => {
    const isOpen = by === "everyone" || (by === "member" && viewer !== null);
    const who = [
      ...(by === "parentOwner" && viewer
        ? parents.map(reference =>
            parentRow(reference, parent => eq(parent.userId, viewer.id)),
          )
        : []),
      ...(viewer ? people.map(isOne) : []),
    ];
    if (!isOpen && who.length === 0) return null;

    return and(
      isOpen ? undefined : or(...who),
      ...Object.entries(where).map(([key, value]) => {
        const reference = references.find(entry => entry.key === key);

        return value === null
          ? isNull(pg[key])
          : typeof value === "object" && reference
            ? parentRow(reference, parent =>
                and(
                  ...Object.entries(value).map(([name, wanted]) =>
                    eq(parent[name], wanted),
                  ),
                ),
              )
            : eq(pg[key], value);
      }),
    );
  };

  const shown = [table.read, ...table.read.others]
    .map(shownBy)
    .filter(condition => condition !== null);
  if (shown.length === 0) return mine;
  const others = and(
    // One part without a condition shows everything.
    shown.includes(undefined) ? undefined : or(...shown),
    ...parents.map(reference =>
      or(
        isNull(pg[reference.key]),
        parentRow(reference, parent =>
          visibleRows(scope, reference.table, parent, [...path, name]),
        ),
      ),
    ),
  );

  // No condition left: everyone may see every row.
  return others && or(mine, others);
};

/** Dates as ISO strings, everything else as stored. */
export const toFeatureRow = (row: Record<string, unknown>): AnyFeatureRow =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      value instanceof Date ? value.toISOString() : value,
    ]),
  ) as AnyFeatureRow;

/**
 * Replaces each reference of `rows` with the row it points at. With `lock`
 * those rows stay as they are until the transaction ends, so a condition that
 * reads them still holds when the change is written.
 */
export const withReferences = async (
  scope: FeatureRuntime & Pick<FeatureScope, "db">,
  name: string,
  rows: readonly AnyFeatureRow[],
  {
    known = {},
    lock,
  }: {
    known?: Readonly<Record<string, readonly AnyFeatureRow[]>>;
    lock?: "share" | "update";
  } = {},
): Promise<AnyFeatureRow[]> => {
  const loaded = await Promise.all(
    referencesOf(tableOf(scope, name).table).map(async reference => {
      const ids = [
        ...new Set(
          rows.flatMap(row => {
            const id = row[reference.key];

            return typeof id === "number" ? [id] : [];
          }),
        ),
      ];
      const found = new Map(
        (known[reference.table] ?? []).map(row => [row.id, row]),
      );
      // Another reference to the same table may point elsewhere.
      const missing = ids.filter(id => !found.has(id));
      if (missing.length > 0) {
        const parent = tableOf(scope, reference.table).pg;
        const query = scope.db
          .select()
          .from(parent)
          .where(inArray(parent.id, missing));
        for (const row of await (lock ? query.for(lock) : query)) {
          const loadedRow = toFeatureRow(row);
          found.set(loadedRow.id, loadedRow);
        }
      }

      return [reference.key, found] as const;
    }),
  );

  return rows.map(row => ({
    ...row,
    ...Object.fromEntries(
      loaded.map(([key, parents]) => [
        key,
        parents.get(row[key] as number) ?? null,
      ]),
    ),
  }));
};

/** What a member reads who has used up what `oncePerUser` allows. */
export const ALREADY_DONE = "You’ve already done this.";

export { UNAVAILABLE };

/** Whether a parent has the values a reference to it asks for. */
export const isAvailable = (
  { where = {} }: Pick<ColumnSpec, "where">,
  parent: AnyFeatureRow,
): boolean =>
  Object.entries(where).every(([key, value]) => parent[key] === value);

/** Whether the date after which a parent can't be chosen has passed. */
export const hasEnded = (
  scope: Pick<FeatureScope, "feature" | "today">,
  { of, table, until }: Pick<ColumnSpec, "of" | "table" | "until">,
  parent: AnyFeatureRow,
): boolean => {
  const end = until === undefined ? null : parent[until];
  if (typeof end !== "string") return false;
  const kind = scope.feature.tables.get(table ?? of ?? "")?.columns[until ?? ""]
    .kind;

  return kind === "date" ? end < scope.today : Date.parse(end) < Date.now();
};

/** The loaded parents of a row. Its own table only counts without another. */
const parentsOf = (
  scope: FeatureScope,
  name: string,
  row: AnyFeatureRow,
): AnyFeatureRow[] => {
  const references = referencesOf(tableOf(scope, name).table);
  const others = references.filter(({ table }) => table !== name);

  return (others.length > 0 ? others : references).flatMap(({ key }) => {
    const parent = row[key] as AnyFeatureRow | null | undefined;

    return parent ? [parent] : [];
  });
};

/** Who a guest is for a declaration's own functions. */
const GUEST: FeatureViewer = { id: 0, name: "", staff: false };

/** The id of a row, loaded or not. */
const idOf = (row: unknown): unknown =>
  typeof row === "object" && row !== null ? (row as AnyFeatureRow).id : row;

/** Whether the viewer is one of the people a rule names, for this row. */
const isAmong = (
  scope: FeatureScope,
  person: ResolvedPeople,
  row: AnyFeatureRow,
): boolean => {
  const { belongs, viewer } = scope;
  if (!viewer) return false;
  if (person.kind === "table" && person.at === null) {
    return (belongs?.get(sourceKey(person))?.length ?? 0) > 0;
  }
  if (person.kind === "column") return idOf(row[person.key]) === viewer.id;
  const [first, second] = person.at ?? [];
  const reached = first === undefined ? row : row[first];
  const id = idOf(
    second === undefined
      ? reached
      : (reached as AnyFeatureRow | null | undefined)?.[second],
  );

  return typeof id === "number" && belongingIds(scope, person).includes(id);
};

/**
 * Whether the viewer is one of the people a rule names anywhere, for what has
 * no row yet.
 */
export const mayBeAmong = (
  scope: FeatureScope,
  { people = [] }: Pick<ResolvedRule, "people">,
): boolean =>
  scope.viewer !== null &&
  people.some(
    person =>
      person.kind === "column" ||
      (scope.belongs?.get(sourceKey(person))?.length ?? 0) > 0,
  );

/** Whether the viewer may put a row there: one of several parents is not enough. */
const mayAddTo = (
  scope: FeatureScope,
  name: string,
  row: AnyFeatureRow,
): boolean => {
  const { viewer } = scope;
  const { create, guests } = tableOf(scope, name).table;
  const { by, people = [] } = create;
  if (!viewer) return guests;
  if (viewer.staff || by === "member") return true;
  if (people.some(person => isAmong(scope, person, row))) return true;
  if (by !== "parentOwner") return false;
  const parents = parentsOf(scope, name, row);

  return (
    parents.length > 0 && parents.every(({ userId }) => userId === viewer.id)
  );
};

/** Whether the viewer is one of those a rule names for this row, its references loaded. */
export const isActor = (
  scope: FeatureScope,
  name: string,
  { by, people = [] }: Pick<ResolvedRule, "by" | "people">,
  row: AnyFeatureRow,
): boolean => {
  const { viewer } = scope;
  if (!viewer) return false;
  if (viewer.staff || by === "member") return true;
  if (people.some(person => isAmong(scope, person, row))) return true;
  if (by === "staff") return false;

  return (
    row.userId === viewer.id ||
    (by === "parentOwner" &&
      parentsOf(scope, name, row).some(({ userId }) => userId === viewer.id))
  );
};

const signInFirst = () => new FeatureError(401, "Sign in to do this.");
const notAllowed = () => new FeatureError(403, "You can’t do this.");

/** @throws A 401 for a guest. */
export const signedIn = ({ viewer }: FeatureScope): FeatureViewer => {
  if (!viewer) throw signInFirst();

  return viewer;
};

/** What a declaration's own functions are called with. */
export const guardArgs = (
  { today }: FeatureScope,
  { id, name, staff }: FeatureViewer,
  row: AnyFeatureRow,
) => ({ row, staff, today, user: { id, name } });

/** What a rule's condition says about a row, or `null` when it allows it. */
const conditionOf = (
  scope: FeatureScope,
  rule: Pick<ResolvedRule, "if">,
  row: AnyFeatureRow,
  viewer: FeatureViewer,
): FeatureError | null => {
  if (!rule.if) return null;
  const answer = rule.if(guardArgs(scope, viewer, row));
  if (answer === true) return null;

  return new FeatureError(
    409,
    typeof answer === "string" ? answer : "This isn’t possible right now.",
  );
};

/**
 * Why the viewer may not do this to the row, or `null` when they may. The
 * condition runs for staff too: it describes the row, not the person.
 */
export const refusalOf = (
  scope: FeatureScope,
  name: string,
  rule: Pick<ResolvedRule, "by" | "if" | "people">,
  row: AnyFeatureRow,
): FeatureError | null => {
  const { viewer } = scope;
  if (!viewer) return signInFirst();
  if (!isActor(scope, name, rule, row)) return notAllowed();

  return conditionOf(scope, rule, row, viewer);
};

/**
 * What the table's `check` says about a row as it would be saved, its
 * references loaded, or `null` when it is fine. For staff too.
 */
export const checkRefusalOf = (
  scope: FeatureScope,
  name: string,
  row: AnyFeatureRow,
): FeatureError | null =>
  conditionOf(
    scope,
    { if: tableOf(scope, name).table.check },
    row,
    scope.viewer ?? GUEST,
  );

/**
 * A row somebody has yet to fill in: reading what the form asks for throws, so
 * that a condition decides only by what is known already.
 */
const unfilled = (
  table: ResolvedFeatureTable,
  known: AnyFeatureRow,
): AnyFeatureRow => {
  const row = { ...known };
  for (const [key, column] of Object.entries(table.columns)) {
    const isKnown = !isCreateField(table, key, column) && !column.computed;
    if (key in row || isKnown) continue;
    Object.defineProperty(row, key, {
      enumerable: true,
      get: () => {
        throw new Error(`${key} is not filled in yet`);
      },
    });
  }

  return row;
};

/**
 * Why the viewer may not add a row, or `null` when they may. `values` has its
 * references loaded; without it, a condition that reads what the form asks for
 * waits until the form is sent.
 */
export const createRefusalOf = (
  scope: FeatureScope,
  name: string,
  parents: Record<string, unknown>,
  values?: Record<string, unknown>,
): FeatureError | null => {
  const { viewer } = scope;
  const { create, guests } = tableOf(scope, name).table;
  if (!viewer && !guests) return signInFirst();
  const row = { ...parents, ...values, createdAt: "", id: 0 };
  if (!mayAddTo(scope, name, { ...row, userId: null })) return notAllowed();
  const added = { ...row, userId: viewer?.id ?? null };
  const refusals = [
    (given: AnyFeatureRow) =>
      conditionOf(scope, create, given, viewer ?? GUEST),
    (given: AnyFeatureRow) => checkRefusalOf(scope, name, given),
  ];
  if (values) {
    return refusals.reduce<FeatureError | null>(
      (refusal, refuse) => refusal ?? refuse(added),
      null,
    );
  }
  const { table } = tableOf(scope, name);
  const blank = unfilled(table, { ...defaultsOf(table), ...added });
  for (const refuse of refusals) {
    try {
      const refusal = refuse(blank);
      if (refusal) return refusal;
    } catch {
      // It depends on the form.
    }
  }

  return null;
};

/**
 * Why a row can't move from its parents to others, or `null` when it can.
 * Moving takes it away from one place and adds it to another, so the
 * conditions of `remove` and the whole `create` rule apply.
 */
export const moveRefusalOf = (
  scope: FeatureScope,
  name: string,
  before: AnyFeatureRow,
  after: AnyFeatureRow,
): FeatureError | null => {
  const { viewer } = scope;
  if (!viewer) return signInFirst();
  const { create, remove } = tableOf(scope, name).table;
  if (!mayAddTo(scope, name, after)) return notAllowed();

  return (
    conditionOf(scope, remove, before, viewer) ??
    conditionOf(scope, create, after, viewer)
  );
};
