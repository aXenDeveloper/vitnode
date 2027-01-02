import type { ColumnSpec } from "@/features/columns";
import type {
  FeatureEffect,
  ResolvedFeature,
  ResolvedFeatureTable,
  ResolvedPeople,
} from "@/features/define";
import type { FeatureWhen } from "@/features/times";

import {
  childrenOf,
  columnLabel,
  isCreateField,
  referencesOf,
} from "@/features/define";
import { isStaffOnly, personColumnOf } from "@/features/people";
import { addDays, todayIn } from "@/features/schema";
import { isAtThatTime, isWhen } from "@/features/times";

import type { Visitor } from "./api.server";
import type { TrialAnswer, TrialFindings } from "./findings";
import type { Member, TrialPeople } from "./people.server";

import { columnValue, otherValue } from "./feature-values";
import { listed, messageOf, TrialSkipped } from "./findings";

type Values = Readonly<Record<string, unknown>>;

export interface StoredRow extends Record<string, unknown> {
  id: number;
}

/** A row of the trial and who added it. */
export interface TrialRow {
  id: number;
  owner: Member;
  parents: TrialRow[];
  table: ResolvedFeatureTable;
  values: Record<string, unknown>;
}

/** What `add` and `prepare` take instead of making it up. */
export interface GivenRow {
  /** Optional references to fill in all the same. */
  filled?: readonly string[];
  owner?: Member;
  parents?: readonly TrialRow[];
  /** Values the row has to have. */
  wanted?: Values;
}

/** What the trial of a feature can do with its rows. */
export interface FeatureRows {
  /** Adds a row as somebody who may. @throws {TrialSkipped} When it is refused. */
  add: (table: ResolvedFeatureTable, given?: GivenRow) => Promise<TrialRow>;
  /** Gets a row past the decision it waits for. */
  approve: (row: TrialRow) => Promise<void>;
  /** Who may add a row under these parents. */
  author: (
    table: ResolvedFeatureTable,
    parents: readonly TrialRow[],
  ) => Promise<Member>;
  readonly feature: ResolvedFeature;
  /** The free times of a table with a `slot()`, by day. */
  freeTimes: (
    table: ResolvedFeatureTable,
    values: Readonly<Record<string, unknown>>,
  ) => Promise<string[][]>;
  /** The row as the list shows it to this visitor. */
  find: (visitor: Visitor, row: TrialRow) => Promise<StoredRow | undefined>;
  readonly findings: TrialFindings;
  /** Somebody a rule names for a row with these parents. */
  insider: (
    person: ResolvedPeople,
    table: ResolvedFeatureTable,
    row: { parents: readonly TrialRow[] },
  ) => Promise<Member | undefined>;
  /** Whether a member is among the people a rule names for this row. */
  isInside: (
    person: Extract<ResolvedPeople, { kind: "table" }>,
    row: Pick<TrialRow, "parents" | "table">,
    member: Member,
  ) => boolean;
  /** Whether `read` shows the row to somebody who has no part in it. */
  isOpenTo: (viewer: "guest" | "member", row: TrialRow) => Promise<boolean>;
  /** Who a row of a table that says who belongs is about. */
  namedIn: (row: TrialRow) => Member[];
  /** A member who added none of the rows. */
  outsider: (rows: readonly TrialRow[]) => Promise<Member>;
  path: (table: ResolvedFeatureTable, rest?: string) => string;
  readonly people: TrialPeople;
  prepare: (
    table: ResolvedFeatureTable,
    given?: GivenRow,
  ) => Promise<Pick<TrialRow, "parents" | "values">>;
  send: (
    visitor: Visitor,
    table: ResolvedFeatureTable,
    values: Record<string, unknown>,
  ) => Promise<TrialAnswer>;
  staff: () => Promise<Member>;
  tryRead: (row: TrialRow, other: Member) => Promise<string[]>;
  readonly timeZone: string;
}

const WRONG_VALUE = [400];
const CREATED = [201];
const DONE = [204];
const CONFLICT = [409];
/** Somebody else's row: not theirs to choose, or not even visible. */
const NOT_THEIRS = [400, 403, 404, 409];

/** More rows than a list of the trial reads at once. */
const MAX_LISTED = 100;

const lower = (key: string, column: ColumnSpec): string =>
  columnLabel(key, column).toLowerCase();

const idOrValue = (value: unknown): unknown =>
  typeof value === "object" && value !== null && "id" in value
    ? value.id
    : (value ?? null);

const isSame = (stored: unknown, wanted: unknown): boolean => {
  const [a, b] = [idOrValue(stored), idOrValue(wanted)];
  if (a === b) return true;
  // A `number` may come as text, and a moment in another way to write it.
  if (typeof a === "number" || typeof b === "number") {
    return a !== null && b !== null && Number(a) === Number(b);
  }

  return (
    typeof a === "string" &&
    typeof b === "string" &&
    b.includes("T") &&
    Date.parse(a) === Date.parse(b)
  );
};

/** Whether a row has all of these values. */
const has = (row: Values, values: Values): boolean =>
  Object.entries(values).every(([key, value]) => isSame(row[key], value));

/** `sold`, `open off` or `price 12`, as the lines of a check say it. */
const described = (
  { columns }: Pick<ResolvedFeatureTable, "columns">,
  values: Values,
  verb = "",
): string =>
  listed(
    Object.entries(values).map(([key, value]) => {
      const column = columns[key];
      if (column.kind === "choice") return String(value).toLowerCase();
      if (column.kind === "flag") {
        return `${lower(key, column)}${verb} ${value === true ? "on" : "off"}`;
      }

      return value === null
        ? `no ${lower(key, column)}`
        : `${lower(key, column)}${verb} ${typeof value === "string" ? value : JSON.stringify(value)}`;
    }),
  );

/** The same after "once": `sold`, `open is off`. */
const settled = (
  table: Pick<ResolvedFeatureTable, "columns">,
  values: Values,
): string => described(table, values, " is");

const tableNamed = (
  { tables }: ResolvedFeature,
  name: string | undefined,
): ResolvedFeatureTable => {
  const table = tables.get(name ?? "");
  if (!table) throw new TrialSkipped(`there is no table ${name ?? ""}`);

  return table;
};

/** A row with everything it has, as staff see it. */
const stored = async (rows: FeatureRows, row: TrialRow): Promise<StoredRow> => {
  const found = await rows.find(await rows.staff(), row);
  if (found) return found;
  rows.findings.problem(
    `GET /api/${rows.path(row.table)} hides a row of ${row.table.name} from staff`,
  );
  throw new TrialSkipped(`${row.table.name} can't be read by staff`);
};

interface Relation {
  average: null | number;
  count: number;
  items: StoredRow[];
  max: null | number;
}

/** What a row says about the rows of `child` that refer to it. */
const relationOf = (row: StoredRow, child: string): Relation | undefined =>
  row[child] as Relation | undefined;

/** How many more rows of `child` fit under a parent. */
const roomFor = async (
  rows: FeatureRows,
  parent: TrialRow,
  child: string,
): Promise<number> => {
  const { count = 0, max = null } =
    relationOf(await stored(rows, parent), child) ?? {};

  return max === null ? Number.POSITIVE_INFINITY : max - count;
};

/**
 * Gives a row these values, by editing it as staff or with the buttons that
 * lead there. Resolves with whether it has them.
 */
const bringTo = async (
  rows: FeatureRows,
  row: TrialRow,
  values: Values,
  /** Leaves out the buttons that change other rows too. */
  { isAlone = false }: { isAlone?: boolean } = {},
): Promise<boolean> => {
  const isThere = async () => has(await stored(rows, row), values);
  if (await isThere()) return true;
  const { actions, columns, update } = row.table;
  const path = `/${String(row.id)}`;
  const isEditable = Object.keys(values).every(
    key =>
      columns[key]?.steps === undefined &&
      (update.fields?.includes(key) ?? true),
  );
  if (isEditable) {
    const staff = await rows.staff();
    await staff.send("PATCH", rows.path(row.table, path), values);
    if (await isThere()) return true;
  }
  const entries = Object.entries(actions).filter(
    ([, { also }]) => !isAlone || also === undefined,
  );
  const sets = ([, { set }]: (typeof entries)[number]) =>
    typeof set === "object" && has(set, values);
  // No button leads there, so pressing others would only spoil the row.
  if (isAlone && !entries.some(sets)) return false;
  // The button that does it, then every step on the way there.
  for (const [name] of [...entries.filter(sets), ...entries]) {
    const staff = await rows.staff();
    await staff.send("POST", rows.path(row.table, `${path}/${name}`));
    if (await isThere()) return true;
  }

  return false;
};

/** Other values for one of `values`, the one in `avoided` last. */
const alternatives = (
  { columns }: ResolvedFeatureTable,
  values: Values,
  avoided: Values = {},
): Values[] => {
  for (const [key, value] of Object.entries(values)) {
    const { kind, max, min, options = [] } = columns[key];
    const others: unknown[] =
      kind === "flag"
        ? [value !== true]
        : kind === "choice"
          ? options.filter(option => option !== value)
          : [Number(value) + 1, Number(value) - 1].filter(
              number => number >= (min ?? number) && number <= (max ?? number),
            );
    if (others.length === 0) continue;

    return others
      .toSorted(
        (a, b) => Number(a === avoided[key]) - Number(b === avoided[key]),
      )
      .map(other => ({ [key]: other }));
  }

  return [];
};

const otherwise = (
  table: ResolvedFeatureTable,
  values: Values,
): undefined | Values => alternatives(table, values).at(0);

/** Whether a page lists its whole table, and the main page none of it. */
const isWhole = (where: Values): boolean => Object.keys(where).length === 0;

/** The feature's own pages that show rows of a table. */
const pagesOf = ({ pages }: ResolvedFeature, table: ResolvedFeatureTable) =>
  pages.filter(page => page.table === table.name);

/** Whether the feature's page and each of its other pages show what they should. */
const expectOnPages = async (
  rows: FeatureRows,
  row: TrialRow,
): Promise<boolean> => {
  const { feature, findings } = rows;
  const pages = pagesOf(feature, row.table);
  const values = await stored(rows, row);
  const isElsewhere = pages.some(
    ({ where }) => !isWhole(where) && has(values, where),
  );
  const expected = [
    ...pages.map(({ name, where }) => ({
      name,
      shows: isWhole(where) ? !isElsewhere : has(values, where),
    })),
    {
      name: "main",
      shows: !isElsewhere && !pages.some(({ where }) => isWhole(where)),
    },
  ];
  let isRight = true;
  for (const { name, shows } of expected) {
    const staff = await rows.staff();
    const path = rows.path(row.table, `?page=${name}&id=${String(row.id)}`);
    const answer = await staff.send("GET", path);
    if (!findings.expect(answer, [200], "staff")) return false;
    const found = (answer.body as { rows?: unknown[] }).rows?.length === 1;
    if (found === shows) continue;
    isRight = false;
    const where = pages
      .map(page => described(row.table, page.where))
      .join(" or ");
    findings.problem(
      `GET /api/${path} ${found ? "shows" : "hides"} a row that is ${pages.some(page => has(values, page.where)) ? "" : "not "}${where}`,
    );
  }

  return isRight;
};

/** A picture the member uploaded is accepted, one of somebody else's is not. */
export const tryPictures = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const uploaded: string[] = [];
  const notes = new Set<string>();
  for (const [key, column] of Object.entries(table.columns)) {
    if (column.kind !== "image" || !isCreateField(table, key, column)) continue;
    const { parents } = await rows.prepare(table);
    const owner = await rows.author(table, parents);
    const picture = await rows.people.picture(owner);
    const row = await rows.add(table, {
      owner,
      parents,
      wanted: { [key]: picture.id },
    });
    const shown = (await stored(rows, row))[key];
    const isShown =
      typeof shown === "string" && /^(?:https?:\/)?\//.test(shown);
    if (!isShown && picture.refused === null) {
      rows.findings.problem(
        `GET /api/${rows.path(table)} gives ${JSON.stringify(shown ?? null)} for an uploaded ${key}, and not its address`,
      );
      continue;
    }
    const stranger = await rows.outsider([row]);
    const theirs = await rows.people.picture(stranger);
    const again = await rows.prepare(table, { owner });
    const answer = await rows.send(owner, table, {
      ...again.values,
      [key]: theirs.id,
    });
    if (
      rows.findings.expect(
        answer,
        WRONG_VALUE,
        `somebody using another member's ${key}`,
      )
    ) {
      uploaded.push(lower(key, column));
    }
    if (picture.refused !== null) {
      notes.add(
        `not tried: uploading a picture, which answers "${picture.refused}"`,
      );
    }
  }

  return [
    ...(uploaded.length > 0
      ? [
          `${listed(uploaded)} ${notes.size > 0 ? "saved" : "uploaded"}, somebody else's refused`,
        ]
      : []),
    ...notes,
  ];
};

/** As many members as there is room for, each with a row under one parent. */
const addSeveral = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
  parent: TrialRow,
  wanted: readonly Values[],
  /** Rows whose authors have one already. */
  taken: readonly TrialRow[] = [],
): Promise<TrialRow[]> => {
  const added: TrialRow[] = [];
  const room = await roomFor(rows, parent, table.name);
  for (const values of wanted.slice(0, room)) {
    const owner =
      table.create.by === "member"
        ? await rows.outsider([parent, ...parent.parents, ...taken, ...added])
        : undefined;
    added.push(
      await rows.add(table, { owner, parents: [parent], wanted: values }),
    );
  }

  return added;
};

/** Stars: the lowest and the highest, what lies beyond, and their average. */
export const tryRatings = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const passed: string[] = [];
  for (const [key, column] of Object.entries(table.columns)) {
    if (column.kind !== "rating" || !isCreateField(table, key, column)) {
      continue;
    }
    const { max = 5, min = 1 } = column;
    const { parents, values } = await rows.prepare(table);
    const author = await rows.author(table, parents);
    let isLimited = true;
    for (const beyond of [min - 1, max + 1]) {
      const answer = await rows.send(author, table, {
        ...values,
        [key]: beyond,
      });
      isLimited =
        rows.findings.expect(answer, WRONG_VALUE, `${key} ${String(beyond)}`) &&
        isLimited;
    }
    if (isLimited) {
      passed.push(
        `${lower(key, column)} ${String(min - 1)} and ${String(max + 1)} refused`,
      );
    }

    const [parent] = parents.filter(row => row.table !== table);
    if (!parent) {
      await rows.add(table, { wanted: { [key]: min } });
      await rows.add(table, { wanted: { [key]: max } });
      continue;
    }
    // Once per member, and only staff or the parent's author add: one of them.
    const isSingle =
      (table.create.by === "parentOwner" || isStaffOnly(table.create)) &&
      personColumnOf(table) === undefined &&
      referencesOf(table).some(({ column: { oncePerUser } }) => oncePerUser);
    const added = await addSeveral(
      rows,
      table,
      parent,
      (isSingle ? [max] : [min, max]).map(stars => ({ [key]: stars })),
    );
    const expected =
      (added.length === 1 && !isSingle ? min : isSingle ? max : min + max) /
      (added.length === 1 ? 1 : 2);
    const { average } =
      relationOf(await stored(rows, parent), table.name) ?? {};
    if (typeof average === "number" && Math.abs(average - expected) < 0.06) {
      passed.push("average right");
    } else {
      rows.findings.problem(
        `GET /api/${rows.path(parent.table)} gives an average of ${String(average ?? null)} for ${table.name} with ${listed(added.map(({ values: { [key]: stars } }) => String(stars)))}`,
      );
    }
  }

  return passed;
};

/** A reference to one's own rows, tried with somebody else's. */
export const tryOwn = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const passed: string[] = [];
  // Staff may choose any row.
  if (table.create.by === "staff") return passed;
  for (const { column, key, table: target } of referencesOf(table)) {
    if (!column.own || !isCreateField(table, key, column)) continue;
    const theirs = await rows.add(tableNamed(rows.feature, target), {
      wanted: column.where,
    });
    const owner = await rows.outsider([theirs, ...theirs.parents]);
    const { parents, values } = await rows.prepare(table, { owner });
    const sender =
      table.create.by === "parentOwner"
        ? await rows.author(table, parents)
        : owner;
    const answer = await rows.send(sender, table, {
      ...values,
      [key]: theirs.id,
    });
    if (
      rows.findings.expect(
        answer,
        NOT_THEIRS,
        `a member with somebody else's ${key}`,
      )
    ) {
      passed.push(`somebody else's ${lower(key, column)} refused`);
    }
  }

  return passed;
};

/** `oncePerUser: "contest"`: one row for everything the parents of a contest have. */
export const tryOncePerGroup = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const passed: string[] = [];
  const { findings } = rows;
  for (const { column, key, table: target } of referencesOf(table)) {
    const group = column.oncePerUser;
    if (typeof group !== "string" || table.create.by !== "member") continue;
    const parentTable = tableNamed(rows.feature, target);
    const groupTable = parentTable.columns[group]?.table;
    const first = await rows.add(parentTable, { wanted: column.where });
    const shared = first.parents.find(row => row.table.name === groupTable);
    if (!shared) continue;
    const [second] = await addSeveral(
      rows,
      parentTable,
      shared,
      [column.where ?? {}],
      [first],
    );
    if (!second) continue;
    const elsewhere = await rows.add(parentTable, { wanted: column.where });
    const member = await rows.outsider([first, second, shared, elsewhere]);
    const sendTo = async (parent: TrialRow) => {
      const { values } = await rows.prepare(table, {
        owner: member,
        parents: [parent],
      });

      return rows.send(member, table, values);
    };

    const row = await rows.add(table, { owner: member, parents: [first] });
    const isOnce = findings.expect(
      await sendTo(second),
      CONFLICT,
      `a member with another ${key} of the same ${group}`,
    );
    const isFreeElsewhere = findings.expect(
      await sendTo(elsewhere),
      CREATED,
      `a member with a ${key} of another ${group}`,
    );
    if (!isOnce || !isFreeElsewhere) continue;
    const remover =
      table.remove.by === "owner" || table.remove.by === "member"
        ? member
        : await rows.staff();
    const removed = await remover.send(
      "DELETE",
      rows.path(table, `/${String(row.id)}`),
    );
    const isFreeAgain =
      DONE.includes(removed.status) &&
      findings.expect(
        await sendTo(second),
        CREATED,
        `a member who removed theirs from the same ${group}`,
      );
    passed.push(
      `one per ${lower(group, parentTable.columns[group])}${isFreeAgain ? ", another once it is removed" : ""}`,
    );
  }

  return passed;
};

/** Whether a page for what is upcoming or past has a row on the right side of now. */
const tryTimePage = async (
  rows: FeatureRows,
  row: TrialRow,
  {
    name,
    time: [key, when],
    url,
    where,
  }: { name: string; time: [string, unknown]; url: string; where: Values },
): Promise<string | undefined> => {
  const { columns } = row.table;
  const days = when === "past" ? -2 : 2;
  const day = addDays(todayIn(rows.timeZone), days);
  const isThere = (value: unknown) =>
    isAtThatTime(columns[key], value, when as FeatureWhen, rows.timeZone);
  const before = (await stored(rows, row))?.[key];
  const isReady =
    isThere(before) ||
    (await bringTo(rows, row, {
      [key]: columns[key].kind === "date" ? day : `${day}T12:00:00.000Z`,
    }));
  const others = Object.fromEntries(
    Object.entries(where).filter(([other]) => other !== key),
  );
  if (!isReady || !has((await stored(rows, row)) ?? {}, others)) {
    return `not tried: ${url}, no row gets there`;
  }
  const answer = await row.owner.send(
    "GET",
    rows.path(row.table, `?page=${name}&id=${String(row.id)}`),
  );
  const { length } =
    (answer.body as { rows?: unknown[] } | undefined)?.rows ?? [];
  if (length === 1) return `${url} has what is ${String(when)}`;
  rows.findings.problem(
    `GET /api/${rows.path(row.table)}?page=${name} leaves out a row whose ${key} is ${String(when)}`,
  );

  return undefined;
};

/** Rows that move to one of the feature's own pages once they have its values. */
export const tryPages = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const moves: string[] = [];
  const notes: string[] = [];
  const { feature, findings } = rows;
  const pages = pagesOf(feature, table);
  for (const { name, where } of pages) {
    const url = `/${feature.name}/${name}`;
    const row = await rows.add(table);
    const time = Object.entries(where).find(([key, value]) =>
      isWhen(table.columns[key], value),
    );
    if (time) {
      const note = await tryTimePage(rows, row, { name, time, url, where });
      if (note) notes.push(note);
      continue;
    }
    if (isWhole(where)) {
      if (await expectOnPages(rows, row)) notes.push(`listed on ${url}`);
      continue;
    }
    const before = otherwise(table, where);
    if (
      (has(await stored(rows, row), where) &&
        !(before && (await bringTo(rows, row, before)))) ||
      !(await expectOnPages(rows, row)) ||
      !(await bringTo(rows, row, where))
    ) {
      notes.push(`not tried: ${url}, no row gets there`);
      continue;
    }
    if (await expectOnPages(rows, row)) {
      moves.push(`${url} once ${settled(table, where)}`);
    }
  }
  if (pages.length > 0) {
    const staff = await rows.staff();
    findings.expect(
      await staff.send("GET", rows.path(table, "?page=no-such-page")),
      WRONG_VALUE,
      "staff with a page that does not exist",
    );
  }

  return [...(moves.length > 0 ? [`moves to ${listed(moves)}`] : []), ...notes];
};

/** A row an action may change. */
interface Watched {
  /** How a problem names it when the action should change it: `its bike`. */
  changed: string;
  /** What the action sets; left out for a row it has nothing to do with. */
  effect?: { set: Values; where: Values };
  /** How a problem names it when it should stay as it is. */
  kept: string;
  row: TrialRow;
  /** What the check says once it changed and that was right. */
  words: string;
}

/** One action about to run, and every row its `also` is about. */
interface Scene {
  row: TrialRow;
  watched: Watched[];
}

/** Runs what may not be possible with made-up values, such as a condition. */
const orNothing = async <Result>(
  run: () => Promise<Result>,
): Promise<Result | undefined> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof TrialSkipped) return undefined;
    throw error;
  }
};

/** The rows around a row of `table` that an effect on `target` is about. */
const watchRows = async (
  rows: FeatureRows,
  {
    effect: { set, where = {} },
    key,
    related,
    row: acting,
    table,
    words,
  }: {
    effect: FeatureEffect<Record<string, unknown>>;
    /** The reference the changed rows share. */
    key: string;
    /** The row they refer to. */
    related: TrialRow;
    /** The row with the action, whose author may have only one. */
    row: TrialRow;
    table: ResolvedFeatureTable;
    words: string;
  },
): Promise<Watched[]> => {
  const watched: Watched[] = [];
  const names = {
    changed: `its other ${table.name}`,
    kept: `one of its ${table.name} that is not ${described(table, where)}`,
    words,
  };
  const watch = async (
    parent: TrialRow,
    wanted: readonly Values[],
    about: Omit<Watched, "row">,
  ) =>
    orNothing(async () => {
      if ((await roomFor(rows, parent, table.name)) < 1) return;
      const owner =
        table.create.by === "member"
          ? await rows.outsider([
              parent,
              ...parent.parents,
              acting,
              ...watched.map(({ row }) => row),
            ])
          : undefined;
      const row = await rows.add(table, {
        filled: [key],
        owner,
        parents: [parent],
      });
      watched.push({ ...about, row });
      for (const values of wanted) {
        // A button with effects of its own would change what is watched.
        if (await bringTo(rows, row, values, { isAlone: true })) break;
      }
    });

  await watch(related, [where], { ...names, effect: { set, where } });
  if (Object.keys(where).length > 0) {
    await watch(related, alternatives(table, where, set), {
      ...names,
      effect: { set, where },
    });
  }
  // Nothing may change in the rows of another one.
  const elsewhere = await orNothing(async () => rows.add(related.table));
  if (elsewhere) {
    const name = `a row of ${table.name} that belongs to another one of ${related.table.name}`;
    await watch(elsewhere, [where], { changed: name, kept: name, words });
  }

  return watched;
};

const sceneOf = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
  also: Readonly<Record<string, unknown>>,
): Promise<Scene> => {
  const { feature } = rows;
  const filled = Object.keys(also).filter(
    key => table.columns[key]?.kind === "ref",
  );
  const row = await rows.add(table, { filled });
  const scene: Scene = { row, watched: [] };
  const referred = (key: string | undefined) => {
    const target = key === undefined ? undefined : table.columns[key].table;

    return row.parents.find(parent => parent.table.name === target);
  };
  for (const [name, effect] of Object.entries(also)) {
    const reference = filled.includes(name) ? referred(name) : undefined;
    if (reference) {
      const values = effect as Values;
      const label = lower(name, table.columns[name]);
      scene.watched.push({
        changed: `its ${label}`,
        effect: { set: values, where: {} },
        kept: `its ${label}`,
        row: reference,
        words: `${label} is ${described(reference.table, values)}`,
      });
      continue;
    }
    if (filled.includes(name)) continue;

    const isOwn = name === table.name;
    const shared = referencesOf(table).map(({ key }) => key);
    const key = isOwn
      ? (shared.find(candidate => candidate in also) ?? shared.at(0))
      : childrenOf(feature, table.name).find(child => child.table.name === name)
          ?.key;
    const related = isOwn ? referred(key) : row;
    if (key === undefined || !related) continue;
    const target = tableNamed(feature, name);
    const rowsEffect = effect as FeatureEffect<Record<string, unknown>>;
    scene.watched.push(
      ...(await watchRows(rows, {
        effect: rowsEffect,
        key,
        related,
        row,
        table: target,
        words: `${isOwn ? "other " : ""}${name} ${described(target, rowsEffect.set)}`,
      })),
    );
  }

  return scene;
};

/**
 * What an action changes in other rows: `bike is sold, other offers declined`.
 * Empty when it declares nothing, or when nothing of it could be tried.
 */
export const tryEffects = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
  action: string,
  /** Actions that may have to come first, in their order. */
  earlier: readonly string[],
): Promise<string> => {
  const { also, set } = table.actions[action];
  if (!also || Object.keys(also).length === 0) return "";
  const { findings } = rows;
  const run = async ({ id }: TrialRow, name: string) => {
    const staff = await rows.staff();

    return staff.send("POST", rows.path(table, `/${String(id)}/${name}`));
  };

  /** What every row should be afterwards, from what it is right before. */
  const expectedOf = async ({ row, watched }: Scene) => {
    const expected: {
      after: Values;
      name: string;
      row: TrialRow;
      words?: string;
    }[] = [];
    for (const { changed, effect, kept, row: other, words } of watched) {
      const before = await stored(rows, other);
      const isChanged = effect !== undefined && has(before, effect.where);
      const keys = Object.keys(
        effect ? { ...effect.where, ...effect.set } : before,
      ).filter(key => key in other.table.columns);
      expected.push({
        after: isChanged
          ? effect.set
          : Object.fromEntries(keys.map(key => [key, before[key]])),
        name: isChanged ? changed : kept,
        row: other,
        words: isChanged ? words : undefined,
      });
    }
    if (typeof set === "object") {
      expected.push({ after: set, name: "the row itself", row });
    }

    return expected;
  };

  let scene = await sceneOf(rows, table, also);
  let expected = await expectedOf(scene);
  let answer = await run(scene.row, action);
  if (answer.status === 409 && earlier.length > 0) {
    scene = await sceneOf(rows, table, also);
    for (const name of earlier) await run(scene.row, name);
    expected = await expectedOf(scene);
    answer = await run(scene.row, action);
  }
  if (answer.status === 409) {
    throw new TrialSkipped(
      `what ${action} also changes, since it answers "${messageOf(answer)}"`,
    );
  }
  if (!findings.expect(answer, DONE, "staff")) return "";

  let isRight = true;
  for (const { after, name, row } of expected) {
    const now = await stored(rows, row);
    const wrong = Object.entries(after).filter(
      ([key, value]) => !isSame(now[key], value),
    );
    if (wrong.length === 0) continue;
    isRight = false;
    const sides = (values: Values) =>
      described(
        row.table,
        Object.fromEntries(wrong.map(([key]) => [key, idOrValue(values[key])])),
      );
    findings.problem(
      `${answer.request}: ${name} should be ${sides(after)} afterwards, and is ${sides(now)}`,
    );
  }
  for (const { row } of scene.watched) {
    if (pagesOf(rows.feature, row.table).length > 0) {
      isRight = (await expectOnPages(rows, row)) && isRight;
    }
  }

  const words = new Set(expected.flatMap(row => row.words ?? []));

  return isRight ? [...words].join(", ") : "";
};

/**
 * The columns an action empties, filled in first: `clears note`. Empty when it
 * empties none that staff can fill in.
 */
export const tryClears = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
  action: string,
  /** Actions that have to come first, in their order. */
  earlier: readonly string[],
): Promise<string> => {
  const { set } = table.actions[action];
  if (typeof set !== "object") return "";
  const emptied = Object.keys(set).filter(
    key => set[key] === null && (table.update.fields?.includes(key) ?? true),
  );
  if (emptied.length === 0) return "";
  const row = await rows.add(table);
  const path = `/${String(row.id)}`;
  const staff = await rows.staff();
  for (const name of earlier) {
    await staff.send("POST", rows.path(table, `${path}/${name}`));
  }
  const filled: string[] = [];
  for (const key of emptied) {
    const value = otherValue(table.columns[key], undefined, rows.timeZone);
    if (value === undefined) continue;
    const { status } = await staff.send("PATCH", rows.path(table, path), {
      [key]: value,
    });
    if (DONE.includes(status)) filled.push(key);
  }
  if (filled.length === 0) return "";
  const answer = await staff.send(
    "POST",
    rows.path(table, `${path}/${action}`),
  );
  if (!DONE.includes(answer.status)) return "";
  const now = await stored(rows, row);
  const kept = filled.filter(key => (now[key] ?? null) !== null);
  if (kept.length > 0) {
    rows.findings.problem(
      `${answer.request}: ${listed(kept)} should be empty afterwards`,
    );

    return "";
  }

  return `clears ${listed(filled.map(key => lower(key, table.columns[key])))}`;
};

/** What a name in `order` sorts by, as a row of the list has it. */
const sortedValue = (
  { feature }: FeatureRows,
  table: ResolvedFeatureTable,
  by: string,
): ((row: StoredRow) => unknown) | null => {
  if (by === "createdAt") return ({ id }) => id;
  const child = childrenOf(feature, table.name).find(
    entry => entry.table.name === by,
  )?.table;
  if (child) {
    const hasStars = Object.values(child.columns).some(
      ({ kind }) => kind === "rating",
    );

    return row => relationOf(row, by)?.[hasStars ? "average" : "count"];
  }
  // How a database compares text depends on its language.
  return ["choice", "text"].includes(table.columns[by].kind)
    ? null
    : ({ [by]: value }) => value;
};

const comparable = (value: unknown): number =>
  typeof value === "string" && Number.isNaN(Number(value))
    ? Date.parse(value)
    : Number(value);

/** Every order of a table, once all the rows of the trial are there. */
export const trySorts = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  // Nobody chose the newest first, so there is nothing to compare.
  if (!table.ordered) return [];
  const { findings } = rows;
  const list = async (sort: string) =>
    (await rows.staff()).send(
      "GET",
      rows.path(table, `?sort=${sort}&limit=${String(MAX_LISTED)}`),
    );
  let isSorted = true;
  for (const sort of table.sorts) {
    const answer = await list(sort);
    if (!findings.expect(answer, [200], "staff")) {
      isSorted = false;
      continue;
    }
    const valueOf = sortedValue(rows, table, sort.replace(/^-/, ""));
    if (!valueOf) continue;
    const values = ((answer.body as { rows?: StoredRow[] }).rows ?? [])
      .map(valueOf)
      .filter(value => value !== null && value !== undefined)
      .map(comparable);
    const direction = sort.startsWith("-") ? -1 : 1;
    if (
      values.some(
        (value, index) =>
          index > 0 && (value - values[index - 1]) * direction < 0,
      )
    ) {
      isSorted = false;
      findings.problem(`${answer.request} is not in that order`);
    }
  }
  isSorted =
    findings.expect(
      await list("no-such-order"),
      WRONG_VALUE,
      "staff with an order that does not exist",
    ) && isSorted;

  return isSorted && table.sorts.length > 1
    ? [`sorted by ${listed(table.sorts)}`]
    : [];
};

/** Two rows of a contest, the second of which is first by its order. */
const addContest = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
  contest: TrialRow,
): Promise<
  | undefined
  | {
      /** One of the rows that made it win, where others decide. */
      vote?: TrialRow;
      what: string;
      winner: TrialRow;
    }
> => {
  const { by, descending } = table.order;
  const child = childrenOf(rows.feature, table.name).find(
    entry => entry.table.name === by,
  );
  const stars = Object.entries(child?.table.columns ?? {}).find(
    ([, { kind }]) => kind === "rating",
  );
  if (child) {
    const [loser, winner] = await addSeveral(rows, table, contest, [{}, {}]);
    if (!winner) return undefined;
    // Nobody twice, since they may have one vote for the whole contest.
    const voters: TrialRow[] = [];
    const addTo = async (parent: TrialRow, wanted: readonly Values[]) => {
      for (const values of wanted) {
        const owner =
          child.table.create.by === "member"
            ? await rows.outsider([loser, winner, contest, ...voters])
            : undefined;
        voters.push(
          await rows.add(child.table, {
            owner,
            parents: [parent],
            wanted: values,
          }),
        );
      }
    };
    if (stars) {
      const [key, { max = 5, min = 1 }] = stars;
      await addTo(loser, [{ [key]: descending ? min : max }]);
      await addTo(winner, [{ [key]: descending ? max : min }]);

      return {
        vote: voters.at(-1),
        what: `${descending ? "best" : "worst"} ${by}`,
        winner,
      };
    }
    await addTo(loser, descending ? [] : [{}, {}]);
    await addTo(winner, [{}]);

    return {
      vote: voters.at(-1),
      what: `${descending ? "most" : "fewest"} ${by}`,
      winner,
    };
  }

  const column = by === "createdAt" ? undefined : table.columns[by];
  if (!column || !["int", "number", "rating"].includes(column.kind)) {
    return undefined;
  }
  const [low, high] = [0, 1].map(round => ({
    [by]: columnValue(column, { round, timeZone: rows.timeZone }),
  }));
  const isAsked = isCreateField(table, by, column);
  const wanted = descending ? [low, high] : [high, low];
  const [loser, winner] = await addSeveral(
    rows,
    table,
    contest,
    isAsked ? wanted : [{}, {}],
  );
  if (!winner) return undefined;
  for (const [index, row] of [loser, winner].entries()) {
    if (!(await bringTo(rows, row, wanted[index]))) return undefined;
  }

  return {
    what: `${descending ? "highest" : "lowest"} ${lower(by, column)}`,
    winner,
  };
};

/** Who wins once the contest is over, and that nobody does before. */
export const tryWinner = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  if (!table.winner) return [];
  const { findings } = rows;
  const { of, when } = table.winner;
  const entries = tableNamed(rows.feature, of);
  const reference = referencesOf(entries).find(
    ({ table: target }) => target === table.name,
  );
  const notTried = (why: string) => [`not tried: the winner, ${why}`];
  const contest = await rows.add(table, { wanted: reference?.column.where });
  const running = otherwise(table, when);
  if (
    has(await stored(rows, contest), when) &&
    !(running && (await bringTo(rows, contest, running)))
  ) {
    return notTried(`since ${table.name} start ${described(table, when)}`);
  }
  const added = await addContest(rows, entries, contest);
  if (!added) return notTried(`since no two ${of} can be compared`);

  const winnersNow = async () =>
    (relationOf(await stored(rows, contest), of)?.items ?? [])
      .filter(({ isWinner }) => isWinner === true)
      .map(({ id }) => id);
  const path = `GET /api/${rows.path(table)}`;
  if ((await winnersNow()).length > 0) {
    findings.problem(
      `${path} names a winner among ${of} before ${table.name} are ${described(table, when)}`,
    );

    return [];
  }
  if (!(await bringTo(rows, contest, when))) {
    return notTried(`since no row gets ${described(table, when)}`);
  }
  const winners = await winnersNow();
  if (winners.length !== 1 || winners[0] !== added.winner.id) {
    findings.problem(
      `${path} names ${winners.length === 0 ? "no winner" : winners.length === 1 ? "the wrong winner" : "several winners"} among ${of} once ${settled(table, when)}, and not the one with the ${added.what}`,
    );

    return [];
  }

  const { vote } = added;
  const isFinal =
    vote !== undefined &&
    findings.expect(
      await (
        await rows.staff()
      ).send("DELETE", rows.path(vote.table, `/${String(vote.id)}`)),
      CONFLICT,
      `staff changing ${vote.table.name} once ${settled(table, when)}`,
    );

  return [
    `${added.what} wins once ${settled(table, when)}${isFinal ? ", and nothing changes after that" : ""}`,
  ];
};
