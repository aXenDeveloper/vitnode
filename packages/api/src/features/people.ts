import type { ColumnSpec } from "./columns";
import type {
  FeatureActor,
  FeatureReader,
  ResolvedFeature,
  ResolvedFeatureTable,
  ResolvedPeople,
  ResolvedReader,
  ResolvedRule,
} from "./define";

/** From nobody but staff to everybody: each one lets in those before it. */
const READERS: readonly FeatureReader[] = [
  "staff",
  "owner",
  "parentOwner",
  "member",
  "everyone",
];
export const ACTORS = READERS.filter(
  (reader): reader is FeatureActor => reader !== "everyone",
);

const isActorName = (name: string): name is FeatureActor =>
  (ACTORS as readonly string[]).includes(name);

type Columns = Readonly<Record<string, ColumnSpec>>;
type Tables = Readonly<Record<string, { columns?: unknown }>>;

const columnsOf = (tables: Tables, table: string): Columns =>
  (tables[table]?.columns ?? {}) as Columns;

/** The references a form asks for by picking a row, and the table of each. */
const referencesIn = (columns: Columns): [key: string, table: string][] =>
  Object.entries(columns).flatMap(([key, { by, kind, table }]) =>
    kind === "ref" && table !== undefined && by === undefined
      ? [[key, table]]
      : [],
  );

/** The `member()` column that says who a row is about, its author without one. */
export const personColumnOf = ({
  columns,
}: {
  columns: Columns;
}): string | undefined =>
  Object.keys(columns).find(key => columns[key].kind === "member");

/** The references that lead from a row of one table to one of another. */
const pathTo = (
  tables: Tables,
  from: string,
  to: string,
  /** How many references a check may follow: a row comes with its parents. */
  steps = 2,
): null | readonly string[] => {
  if (from === to) return [];
  if (steps === 0) return null;
  const references = referencesIn(columnsOf(tables, from));
  const direct = references.find(([, table]) => table === to);
  if (direct) return [direct[0]];
  for (const [key, table] of references) {
    if (table === from) continue;
    const rest = pathTo(tables, table, to, steps - 1);
    if (rest) return [key, ...rest];
  }

  return null;
};

/** More references than a declaration can sensibly chain. */
const ANY_DISTANCE = 8;
/** What a row starts as that somebody has yet to look at. */
const UNDECIDED = /^(?:applied|pending|requested|waiting)$/i;

interface Place {
  at: string;
  fail: (message: string) => never;
  table: string;
  tables: Tables;
}

/** What a name in a rule stands for besides the actors every feature has. */
const peopleNamed = (
  name: string,
  { at, fail, table, tables }: Place,
): ResolvedPeople => {
  const columns = columnsOf(tables, table);
  const actors = [
    ...(at.endsWith(".read") ? ["everyone"] : []),
    ...ACTORS,
  ].join(", ");
  if (columns[name]?.kind === "member") {
    return { key: name, kind: "column" };
  }
  if (name in tables) {
    const belonging = columnsOf(tables, name);
    for (const [key, { decision, default: first, kind }] of Object.entries(
      belonging,
    )) {
      if (kind !== "choice" || decision || !UNDECIDED.test(String(first))) {
        continue;
      }
      fail(
        `${at} names "${name}", where ${key} starts as "${String(first)}", and that alone lets them in. Use ${key}: decision(), so that only approved ones count.`,
      );
    }
    const references = referencesIn(belonging);
    for (const [of, target] of references) {
      const path = pathTo(tables, table, target);
      if (path) return { at: path, kind: "table", of, table: name };
    }
    for (const [of, target] of references) {
      if (!pathTo(tables, table, target, ANY_DISTANCE)) continue;
      fail(
        `${at} names "${name}", which is about ${target}, and a row of ${table} is too far from one. Give ${table} a ref("${target}") like ${of} of its own.`,
      );
    }

    return { at: null, kind: "table", table: name };
  }
  for (const [key, target] of referencesIn(columns)) {
    if (columnsOf(tables, target)[name]?.kind === "member") {
      return { at: [key], column: name, kind: "table", table: target };
    }
  }
  // The coach of the team that plays the match this row is about.
  const others = Object.keys(tables).filter(
    other => columnsOf(tables, other)[name]?.kind === "member",
  );
  for (const other of others) {
    const path = pathTo(tables, table, other);
    if (path) return { at: path, column: name, kind: "table", table: other };
  }
  const [other] = others;
  if (other !== undefined) {
    if (pathTo(tables, table, other, ANY_DISTANCE)) {
      fail(
        `${at} names "${name}" of ${other}, and a row of ${table} is too far from one. Give ${table} a ref("${other}") of its own.`,
      );
    }

    return { at: null, column: name, kind: "table", table: other };
  }

  return fail(
    `${at} is ${JSON.stringify(name)}. Use ${actors}, a member() column such as coach: member(), or a table that says who belongs: ${Object.keys(tables).join(", ")}.`,
  );
};

/** What `by` names, one or several, settled. */
export const resolveBy = (
  by: unknown,
  place: Place,
): { by: FeatureReader; people: ResolvedPeople[] } => {
  const names = [by].flat();
  if (names.length === 0 || names.some(name => typeof name !== "string")) {
    place.fail(
      `${place.at} is ${JSON.stringify(by)}. Use ${ACTORS.join(", ")}, or a list of them.`,
    );
  }
  const known = names as string[];
  const isOpen = (name: string): name is FeatureReader =>
    name === "everyone" || isActorName(name);
  const people = known
    .filter(name => !isOpen(name))
    .map(name => peopleNamed(name, place));

  return {
    by:
      READERS.findLast(reader =>
        known.some(name => isOpen(name) && name === reader),
      ) ?? "staff",
    people,
  };
};

/** Every reader of `read`, the most open first. */
export const resolveRead = (
  read: unknown,
  place: Place,
): ResolvedReader & { others: ResolvedReader[] } => {
  const rules = (Array.isArray(read) ? read : [read]).map(
    (rule: unknown): ResolvedReader => {
      const { by, where = {} } =
        typeof rule === "object" && rule !== null
          ? (rule as { by?: unknown; where?: Record<string, unknown> })
          : { by: rule };

      return { ...resolveBy(by, place), where };
    },
  );
  const [first, ...others] = rules.toSorted(
    (a, b) => READERS.indexOf(b.by) - READERS.indexOf(a.by),
  );

  return { ...first, others };
};

/** Whether nobody but staff may. */
export const isStaffOnly = ({
  by,
  people = [],
}: Pick<ResolvedRule, "people"> & { by: FeatureReader }): boolean =>
  by === "staff" && people.length === 0;

/** Every rule of a table that may name people. */
const rulesOf = ({
  actions,
  create,
  read,
  remove,
  update,
}: ResolvedFeatureTable): { people?: readonly ResolvedPeople[] }[] => [
  create,
  read,
  ...read.others,
  remove,
  update,
  ...(Object.values(actions) as unknown as ResolvedRule[]),
];

/** What a rule asks about the viewer: their rows in a table of people. */
export type PeopleSource = Extract<ResolvedPeople, { kind: "table" }>;

/** What {@link PeopleSource} is called among what the viewer belongs to. */
export const sourceKey = ({
  column,
  table,
}: Pick<PeopleSource, "column" | "table">): string =>
  column === undefined ? table : `${table}.${column}`;

const peopleIn = ({ tables }: Pick<ResolvedFeature, "tables">) =>
  [...tables.values()].flatMap(table =>
    rulesOf(table).flatMap(({ people = [] }) =>
      people.map(person => ({ person, table })),
    ),
  );

/** Everything the rules of a feature ask about the viewer, once each. */
export const peopleSources = (
  feature: Pick<ResolvedFeature, "tables">,
): PeopleSource[] => [
  ...new Map(
    peopleIn(feature).flatMap(({ person }) =>
      person.kind === "table" ? [[sourceKey(person), person] as const] : [],
    ),
  ).values(),
];

/** The `member()` columns that rules go by, as `table.column`. */
export const namedColumns = (
  feature: Pick<ResolvedFeature, "tables">,
): Set<string> =>
  new Set(
    peopleIn(feature).flatMap(({ person, table }) => {
      if (person.kind === "table") {
        return person.column === undefined ? [] : [sourceKey(person)];
      }

      return [`${table.name}.${person.key}`];
    }),
  );
