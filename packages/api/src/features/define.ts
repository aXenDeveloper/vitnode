import type { SiteNavigationIconId } from "@/lib/site-navigation-display";

import {
  isSiteNavigationIconId,
  SITE_NAVIGATION_ICON_IDS,
} from "@/lib/site-navigation-display";

import type {
  CartLine,
  Column,
  ColumnKind,
  ColumnSpec,
  DecisionRule,
} from "./columns";
import type { ResolvedSteps } from "./steps";

import { humanize, WEEKDAYS } from "./columns";
import { isStaffOnly, peopleSources, resolveBy, resolveRead } from "./people";
import {
  addDays,
  columnSchema,
  daysAhead,
  isStartingPicture,
  roundedFor,
  todayIn,
} from "./schema";
import { beforeItsTime, slotLabel, slotOf, slotProblem } from "./slots";
import { closedAfterFirstStep, withStepActions } from "./steps";
import { isWhen } from "./times";

/** Every table's columns, by table name. */
export type FeatureTables = Record<string, Record<string, Column>>;

/**
 * Who may do something, narrowest last. Staff (moderators granted the
 * feature's permission, and everyone with full access) may do all of it.
 *
 * - `member`: everyone signed in.
 * - `parentOwner`: who added the row, or the row it refers to.
 * - `owner`: who added the row.
 * - `staff`: nobody else.
 */
export type FeatureActor = "member" | "owner" | "parentOwner" | "staff";

/** Who sees rows: a {@link FeatureActor}, or `everyone`, guests included. */
export type FeatureReader = "everyone" | FeatureActor;

type ValueOf<C> = C extends Column<infer Value> ? Value : never;
/** What a starting row may hold: a day can also be a number of days from then. */
type SeedOf<C> =
  C extends Column<infer Value, string, infer Seed>
    ? unknown extends Seed
      ? Value
      : Seed | Value
    : never;
type TargetOf<C> = C extends Column<unknown, infer Target> ? Target : never;

/** What every row has besides its own columns. */
export interface FeatureRowBase {
  /** When it was added, as an ISO string. */
  createdAt: string;
  id: number;
  /** Who added it; `null` once the account is deleted, and for starting rows. */
  userId: null | number;
}

/** A row's own columns, references as ids. */
export type FeatureValues<Columns> = {
  -readonly [Name in keyof Columns]: ValueOf<Columns[Name]>;
};

/** A starting row, see {@link FeatureTableInput.seed}. */
export type FeatureSeed<Columns> = {
  -readonly [Name in keyof Columns]?: SeedOf<Columns[Name]>;
} & { by?: string };

/** A row with each reference replaced by the row it points at. */
export type FeatureRowValues<
  Tables extends FeatureTables,
  Name extends keyof Tables,
> = FeatureRowBase & {
  -readonly [Key in keyof Tables[Name]]: [TargetOf<Tables[Name][Key]>] extends [
    never,
  ]
    ? ValueOf<Tables[Name][Key]>
    : TargetOf<Tables[Name][Key]> extends keyof Tables
      ? | (FeatureRowBase & FeatureValues<Tables[TargetOf<Tables[Name][Key]>]>)
        | (null extends ValueOf<Tables[Name][Key]> ? null : never)
      : never;
};

/** The names of all columns of a feature. */
type ColumnNamesOf<Tables extends FeatureTables> = {
  [Name in keyof Tables]: keyof Tables[Name];
}[keyof Tables] &
  string;

/**
 * Who may do something: a {@link FeatureActor}, a `member()` column of this
 * table or of the one it refers to, or a table that says who belongs: whoever
 * has a row of their own there for the same group, team or whatever both refer
 * to, approved when it has a `decision()`. A list lets in everybody it names.
 */
export type FeatureWho<Tables extends FeatureTables> =
  | (keyof Tables & string)
  | ColumnNamesOf<Tables>
  | FeatureActor;

/** One or several of {@link FeatureWho}. */
export type FeaturePeople<Tables extends FeatureTables> =
  | FeatureWho<Tables>
  | readonly FeatureWho<Tables>[];

/** Values rows need to have; a `ref` column takes those of the row it points at. */
type FeatureReadWhere<
  Tables extends FeatureTables,
  Name extends keyof Tables,
> = {
  [Key in keyof Tables[Name]]?:
    | ([TargetOf<Tables[Name][Key]>] extends [never]
        ? never
        : TargetOf<Tables[Name][Key]> extends keyof Tables
          ? Partial<FeatureValues<Tables[TargetOf<Tables[Name][Key]>]>>
          : never)
    | ValueOf<Tables[Name][Key]>;
};

/** Who sees which rows. */
type FeatureReadRule<Tables extends FeatureTables, Name extends keyof Tables> =
  | "everyone"
  | {
      by: "everyone" | FeaturePeople<Tables>;
      /** Only rows with these values; the row's author still sees it. */
      where?: FeatureReadWhere<Tables, Name>;
    }
  | FeatureWho<Tables>;

/** What a guard is called with, on the server, for the row about to change. */
export interface FeatureGuardArgs<Row> {
  /** The row, its references loaded: `row.group.title`. For `create`, the row about to be added. */
  row: Row;
  /** Whether the member is staff of this feature. */
  staff: boolean;
  /** Today in the site's time zone, e.g. `"2026-12-31"`. */
  today: string;
  /** Who is asking. A guest, with `create: "everyone"`, is `{ id: 0, name: "" }`. */
  user: { id: number; name: string };
}

/** `true` to allow, or the sentence the member reads instead. */
export type FeatureGuard<Row> = (
  args: FeatureGuardArgs<Row>,
) => boolean | string;

/** Who may make a change, with an optional condition on the row. */
export type FeatureRule<Row, Field, Who extends string = FeatureActor> =
  | readonly Who[]
  | Who
  | {
      by: readonly Who[] | Who;
      /** `update`: the only columns it may change. */
      fields?: readonly Field[];
      /** Checked on the server with the row locked, for staff too. */
      if?: FeatureGuard<Row>;
    };

/** Changes to the rows of a table: those with the values of `where`, or all. */
export interface FeatureEffect<Values> {
  set: Partial<Values>;
  where?: Partial<Values>;
}

/** {@link FeatureAction.also} as the engine handles it. */
export type FeatureEffects = Record<
  string,
  FeatureEffect<Record<string, unknown>> | Record<string, unknown>
>;

/** {@link FeatureAction.also}, typed from the tables. */
export type FeatureEffectsOf<
  Tables extends FeatureTables,
  Name extends keyof Tables,
> = {
  [
    Key in keyof Tables[Name] as [TargetOf<Tables[Name][Key]>] extends [never]
      ? never
      : Key
  ]?: TargetOf<Tables[Name][Key]> extends keyof Tables
    ? Partial<FeatureValues<Tables[TargetOf<Tables[Name][Key]>]>>
    : never;
} & { [Table in keyof Tables]?: FeatureEffect<FeatureValues<Tables[Table]>> };

/** A named change, like "Cancel order": one button, no form. */
export interface FeatureAction<
  Row,
  Values,
  Effects = FeatureEffects,
  Who extends string = string,
> {
  /**
   * What else changes with it, in the same transaction. By name: a `ref` column
   * for the row it points at, a table that refers to this one for its rows, or
   * this table itself for the others with the same reference.
   *
   * @example
   * ```ts
   * // Accepting an offer sells the bike and declines the other offers.
   * also: { bike: { status: "sold" }, offers: { where: { status: "open" }, set: { status: "declined" } } }
   * ```
   */
  also?: Effects;
  by: readonly Who[] | Who;
  /** Asks before running, with this sentence. */
  confirm?: string;
  if?: FeatureGuard<Row>;
  /** The button. Made from the action's key when left out. */
  label?: string;
  /** The new values, or a function that returns them. */
  set: ((args: FeatureGuardArgs<Row>) => Partial<Values>) | Partial<Values>;
}

/** The words a table's buttons use. */
export interface FeatureLabels {
  /** The button a `steps` column with `cancel` adds, e.g. "Cancel order". */
  cancel?: string;
  /** The button that adds a row, e.g. "Post a group" or "Join". */
  create?: string;
  /** What an empty list says, e.g. "No groups yet". */
  empty?: string;
  /** The button that takes a member's own row back, e.g. "Leave". */
  remove?: string;
}

export interface FeatureTableInput<
  Tables extends FeatureTables,
  Name extends keyof Tables,
> {
  /** Named changes, each run with `POST /{table}/{id}/{action}`. */
  actions?: Record<
    string,
    FeatureAction<
      FeatureRowValues<Tables, Name>,
      FeatureValues<Tables[Name]>,
      FeatureEffectsOf<Tables, Name>,
      FeatureWho<Tables>
    >
  >;
  /**
   * A table that refers to this one: whoever adds a row here gets one there
   * too, e.g. the first place in their own group. They keep it for as long as
   * their row exists, unless that table's `remove` has an `if` of its own.
   */
  authorJoins?: string;
  /**
   * Who hears of a new row that nobody has to answer: the authors of the rows
   * it refers to, like those of a recipe with a new comment, or staff.
   */
  notify?: "parentOwner" | "staff";
  /**
   * What has to hold for a row that is saved, for staff too: `true`, or the
   * sentence the member reads. It gets the new row with its references, when
   * one is added and when `update` changes one. Actions are not checked.
   */
  check?: FeatureGuard<FeatureRowValues<Tables, Name>>;
  /**
   * Columns the server works out, like a total. Nobody is asked for them or can
   * send them. They get the new row with its references, when it is added and
   * when somebody edits it, in this order, and decimals are rounded.
   *
   * @example
   * ```ts
   * compute: { total: ({ row }) => row.room.price * row.nights },
   * ```
   */
  compute?: {
    [Key in keyof Tables[Name]]?: (
      args: FeatureGuardArgs<FeatureRowValues<Tables, Name>>,
    ) => ValueOf<Tables[Name][Key]>;
  };
  /** Every table also has `id`, `createdAt` and the member who added the row. */
  columns: Tables[Name];
  /**
   * Who adds rows. Nobody but staff when left out. `everyone` lets guests add
   * one too, e.g. a message from a contact form; only staff can read such a
   * table, and its author when they were signed in.
   */
  create?:
    | "everyone"
    | FeatureRule<FeatureRowValues<Tables, Name>, never, FeatureWho<Tables>>;
  labels?: FeatureLabels;
  /**
   * Refuses a row whose time overlaps that of another one, for bookings. `from`
   * and `to` are `date()` or `datetime()` columns, `per` the `ref()` it counts
   * for: `{ per: "room", from: "arrival", to: "departure" }`. One may begin when
   * another ends. What is cancelled or rejected is free again.
   */
  noOverlap?: {
    from: keyof Tables[Name] & string;
    per?: keyof Tables[Name] & string;
    to: keyof Tables[Name] & string;
  };
  /**
   * `"-createdAt"` (newest first) unless set: a column, or a table whose rows
   * refer to this one, to sort by how many there are, or by their average when
   * they have a `rating()`. `-` for descending. With a list, people can choose:
   * `["-createdAt", "-reviews", "price"]`.
   */
  order?: readonly string[] | string;
  /**
   * Who sees rows. Staff see all. A row that refers to another is never more
   * public than that row. With a list, one of them is enough:
   * `["members", { by: "everyone", where: { group: { private: false } } }]`.
   */
  read:
    | FeatureReadRule<Tables, Name>
    | readonly FeatureReadRule<Tables, Name>[];
  /**
   * Gives each row a page of its own at `/{feature}/{id}`, with everything it
   * has: the list then only shows its picture, heading and short values.
   * What a `cart()` holds has one unless this is `false`.
   */
  rowPages?: boolean;
  /** Who deletes rows. Nobody but staff when left out. */
  remove?: FeatureRule<
    FeatureRowValues<Tables, Name>,
    never,
    FeatureWho<Tables>
  >;
  /**
   * Rows the migration that creates the table adds. References are `1`, `2`, …
   * in order. `by` names the member who added the row, if there is one. A
   * `date` also takes a number: that many days from then, `2` or `-1`, or the
   * next day that is not `closed`. A `datetime` takes `"+2 18:00"`.
   */
  seed?: readonly FeatureSeed<Tables[Name]>[];
  /** Columns no two rows may share together, e.g. `["day", "slot"]`; `"user"` is the author. */
  unique?: readonly ((keyof Tables[Name] & string) | "user")[];
  /** Who edits rows. Nobody but staff when left out. */
  update?: FeatureRule<
    FeatureRowValues<Tables, Name>,
    keyof Tables[Name] & string,
    FeatureWho<Tables>
  >;
  /**
   * Marks the first row of another table as the winner once a row here has
   * these values: `{ of: "entries", when: { status: "closed" } }`. That table
   * needs an `order` by votes, average or a number; equal rows all win.
   */
  winner?: {
    of: string;
    when: Partial<FeatureValues<Tables[Name]>>;
  };
}

/** A page of its own for some rows of a table, see {@link FeatureInput.pages}. */
export type FeaturePageInput<Tables extends FeatureTables> = {
  [Name in keyof Tables]: {
    description?: string;
    /** `true` adds it to the header menu. The feature's page links to it anyway. */
    nav?: boolean;
    table: Name;
    title: string;
    /**
     * The rows it shows; the feature's main page leaves them out. Without it,
     * the whole table has this page, except for rows that are on another one.
     * A `date` or `datetime` column takes `"upcoming"`, which starts with the
     * next one, or `"past"`, which starts with the last.
     */
    where?: Partial<FeatureValues<Tables[Name]>>;
  };
}[keyof Tables];

/** What the home page shows of a feature, see {@link FeatureInput.home}. */
export type FeatureHomeInput<Tables extends FeatureTables> = {
  [Name in keyof Tables]: {
    /** How many rows, 3 unless set. `1` is drawn big. */
    limit?: number;
    table: Name;
    /** The heading over them, the feature's title unless set. */
    title?: string;
    /** Which rows, as in `pages`: `{ kickoff: "upcoming" }` is the next match. */
    where?: Partial<FeatureValues<Tables[Name]>>;
  };
}[keyof Tables];

export interface FeatureInput<Tables extends FeatureTables> {
  /** One sentence under the page's title. */
  description?: string;
  /**
   * What the site's home page shows of it: the newest rows of a public table
   * with `rowPages` unless set, and nothing with `false`.
   *
   * @example
   * ```ts
   * home: { table: "matches", title: "Next match", where: { kickoff: "upcoming" }, limit: 1 },
   * ```
   */
  home?: false | FeatureHomeInput<Tables>;
  /** The navigation icon. */
  icon?: SiteNavigationIconId;
  /** `false` keeps the page out of the header menu. */
  nav?: boolean;
  /**
   * More pages, by the last part of their URL: `sold` is `/{feature}/sold`.
   *
   * @example
   * ```ts
   * pages: { sold: { title: "Sold bikes", table: "bikes", where: { status: "sold" } } },
   * ```
   */
  pages?: Record<string, FeaturePageInput<Tables>>;
  tables: {
    [Name in keyof Tables]: FeatureTableInput<Tables, Name>;
  };
  /** The page's title, and its name in the navigation and under AdminCP → Staff. */
  title: string;
}

declare const featureTables: unique symbol;

/** What {@link defineFeature} returns: the declaration, and the types a page reads. */
export type Feature<Tables extends FeatureTables = FeatureTables> =
  FeatureInput<Tables> & { readonly [featureTables]?: Tables };

/** The tables a {@link Feature} declares. */
export type TablesOf<Declared> = Declared extends {
  readonly [featureTables]?: infer Tables;
}
  ? NonNullable<Tables>
  : never;

/** A row as the engine handles it, its types already checked against the declaration. */
export type AnyFeatureRow = FeatureRowBase & Record<string, unknown>;

/**
 * People a rule names besides its {@link FeatureActor}: `at` are the references
 * to follow from the row, none for the row itself.
 */
export type ResolvedPeople =
  | {
      /** `null` for a table that has nothing in common with this one. */
      at: null | readonly string[];
      /** The `member()` column that names them, when `table` is not a list of people. */
      column?: string;
      kind: "table";
      /** The reference of `table` that leads to the same row as `at`. */
      of?: string;
      table: string;
    }
  | { key: string; kind: "column" };

/** A rule with every form it may take settled. */
export interface ResolvedRule {
  /** The most open of the actors it names, `staff` when it names none. */
  by: FeatureActor;
  /** Who it lets in besides them. */
  people?: readonly ResolvedPeople[];
  fields?: readonly string[];
  if?: FeatureGuard<AnyFeatureRow>;
  /** Whoever started the row it belongs to can't remove theirs. */
  keepsAuthor?: true;
}

/** A named action, who may run it settled. */
export type ResolvedAction = Omit<
  FeatureAction<AnyFeatureRow, Record<string, unknown>>,
  "by"
> &
  Pick<ResolvedRule, "by" | "people">;

/** Who sees the rows with the values of `where`. */
export interface ResolvedReader {
  by: FeatureReader;
  people: readonly ResolvedPeople[];
  where: Record<string, unknown>;
}

/** What a starting row may hold in a column. */
export type FeatureSeedValue =
  | boolean
  | null
  | number
  | readonly Pick<CartLine, "id" | "quantity">[]
  | string;

/** One function of {@link FeatureTableInput.compute} as the engine calls it. */
export type FeatureCompute = (args: FeatureGuardArgs<AnyFeatureRow>) => unknown;

export interface ResolvedFeatureTable {
  actions: Record<string, ResolvedAction>;
  authorJoins?: string;
  check?: FeatureGuard<AnyFeatureRow>;
  columns: Record<string, ColumnSpec>;
  compute: Record<string, FeatureCompute>;
  create: ResolvedRule;
  /** Whether guests may add rows too; `create.by` is then `member`. */
  guests: boolean;
  labels: FeatureLabels;
  name: string;
  notify?: "parentOwner" | "staff";
  noOverlap?: { from: string; per?: string; to: string };
  /** Whether the declaration names an `order`. */
  ordered: boolean;
  /** The first of {@link ResolvedFeatureTable.sorts}. */
  order: { by: string; descending: boolean };
  read: ResolvedReader & { others: readonly ResolvedReader[] };
  remove: ResolvedRule;
  rowPages: boolean;
  seed: readonly Record<string, FeatureSeedValue>[];
  /** Every order people can choose, the default first, as in `order`. */
  sorts: readonly string[];
  steps: readonly ResolvedSteps[];
  unique: readonly string[];
  update: ResolvedRule;
  winner?: { of: string; when: Record<string, unknown> };
}

/** A page of {@link FeatureInput.pages}. */
export interface ResolvedFeaturePage {
  description?: string;
  /** The last part of its URL. */
  name: string;
  nav: boolean;
  table: string;
  title: string;
  where: Record<string, unknown>;
}

export interface ResolvedFeatureHome {
  limit: number;
  table: string;
  title?: string;
  where: Record<string, unknown>;
}

export interface ResolvedFeature {
  description?: string;
  /** `null` for nothing, left out for what VitNode chooses. */
  home?: null | ResolvedFeatureHome;
  icon?: SiteNavigationIconId;
  /** The folder's name, and the page's URL. */
  name: string;
  nav: boolean;
  pages: readonly ResolvedFeaturePage[];
  tables: ReadonlyMap<string, ResolvedFeatureTable>;
  title: string;
}

/** Names a feature folder can't have, because the page's URL is taken or means something else. */
const RESERVED_FEATURES = new Set(["admin", "api", "assets", "generated"]);
/** Every row has these already. */
const RESERVED_COLUMNS = new Set(["can", "createdAt", "id", "user", "userId"]);
const FEATURE_NAME = /^[a-z][a-z\d]*(?:-[a-z\d]+)*$/;
const IDENTIFIER = /^[a-z][A-Za-z\d]*$/;
/** PostgreSQL cuts longer names, which could make two tables one. */
const MAX_TABLE_NAME = 50;

const FEATURE_KEYS = [
  "title",
  "description",
  "home",
  "icon",
  "nav",
  "pages",
  "tables",
];
const HOME_KEYS = ["limit", "table", "title", "where"];
/** A whole price list fits; more rows are for the page of the feature. */
const MAX_HOME_ROWS = 50;
const TABLE_KEYS = [
  "columns",
  "read",
  "create",
  "update",
  "remove",
  "actions",
  "authorJoins",
  "check",
  "compute",
  "labels",
  "notify",
  "noOverlap",
  "order",
  "rowPages",
  "seed",
  "unique",
  "winner",
];
const COMMON_KEYS = ["ask", "default", "hint", "label", "optional"];
/** What a builder stores under another name than its option. */
const STORED_KEYS = [
  "computed",
  "decision",
  "kind",
  "maxRows",
  "of",
  "options",
  "steps",
  "table",
];
/** What the builder of each kind takes besides {@link COMMON_KEYS}. */
const COLUMN_KEYS: Record<ColumnSpec["kind"], readonly string[]> = {
  cart: ["max", "price", "stock", "until", "where"],
  choice: [],
  date: ["closed", "from", "maxDays"],
  datetime: ["from", "maxDays", "slot"],
  flag: [],
  image: [],
  member: [],
  int: ["max", "min"],
  number: ["currency", "decimals", "max", "min"],
  rating: ["max", "min"],
  ref: [
    "by",
    "count",
    "max",
    "needs",
    "oncePerUser",
    "onDelete",
    "own",
    "until",
    "where",
  ],
  text: ["max", "min", "multiline", "unique"],
};

const STEPS_KEYS = ["cancel", "default", "label"];
/** Kinds `ref(…, { where })` may compare. */
const WHERE_KINDS: readonly (string | undefined)[] = ["choice", "flag", "int"];
const PAGE_KEYS = ["description", "nav", "table", "title", "where"];
/** A page's name can't look like the number of a row. */
const PAGE_NAME = /^[a-z][a-z\d]*(?:-[a-z\d]+)*$/;
/** `"+2 18:00"`, a starting moment counted from the day it is written. */
export const SEED_MOMENT = /^([+-]\d{1,4}) ([01]?\d|2[0-3]):([0-5]\d)$/;
const MAX_SEED_DAYS = 9999;

/** Whether a starting value is counted from the day it is written. */
const isRelative = ({ kind }: ColumnSpec, value: unknown): boolean =>
  (kind === "date" &&
    typeof value === "number" &&
    Number.isInteger(value) &&
    Math.abs(value) <= MAX_SEED_DAYS) ||
  (kind === "datetime" && typeof value === "string" && SEED_MOMENT.test(value));

const listed = (values: readonly string[]): string => values.join(", ");

/** The database name of a feature's table. */
export const featureTableName = (feature: string, table: string): string =>
  `app_${feature.replaceAll("-", "_")}_${table}`;

/**
 * Declares a feature of this app: its tables, who may read and change them,
 * and the actions on a row. Export it as the default of
 * `src/features/<name>/server.ts`; the page is then at `/<name>`.
 *
 * Wrong declarations fail `vitnode dev`, `vitnode build` and
 * `vitnode db:prepare` with a message that says what to change.
 *
 * @example
 * ```ts
 * import { choice, defineFeature, text } from "@vitnode/api/feature";
 *
 * export default defineFeature({
 *   title: "Ideas",
 *   icon: "lightbulb",
 *   tables: {
 *     ideas: {
 *       columns: {
 *         title: text({ max: 120 }),
 *         status: choice(["open", "done"], { default: "open" }),
 *       },
 *       read: "everyone",
 *       create: "member",
 *       remove: "owner",
 *     },
 *   },
 * });
 * ```
 */
export const defineFeature = <const Tables extends FeatureTables>(
  feature: FeatureInput<Tables>,
): Feature<Tables> => feature;

const ruleOf = (
  rule: unknown,
  place: Parameters<typeof resolveBy>[1],
): ResolvedRule => {
  const given =
    typeof rule === "object" && rule !== null && !Array.isArray(rule)
      ? (rule as ResolvedRule)
      : { by: rule ?? "staff" };
  const { by, people } = resolveBy(given.by, place);
  if (by === "everyone") {
    return place.fail(
      `${place.at} can’t be "everyone". Use "member" for everybody with an account.`,
    );
  }

  return { ...given, by, ...(people.length > 0 ? { people } : {}) };
};

/**
 * Members who started something by adding a row stay in it: otherwise a group
 * could go on without the one who can close it.
 */
const keepsItsAuthor = (remove: ResolvedRule, key: string): ResolvedRule => ({
  ...remove,
  keepsAuthor: true,
  if: ({ row, staff }) => {
    const parent = (row as unknown as Record<string, AnyFeatureRow | null>)[
      key
    ];

    return (
      staff ||
      row.userId === null ||
      parent?.userId !== row.userId ||
      "You started this, so you stay in it. You can delete it instead."
    );
  },
});

const SEED_HINT: Partial<Record<ColumnSpec["kind"], string>> = {
  date: " Or a number of days from now, e.g. 2.",
  datetime: ' Or days from now and a time, e.g. "+2 18:00".',
  member: ' Write their name, e.g. "Leo".',
};

/** The options of a single column, apart from what other tables say about it. */
const checkColumn = (
  column: ColumnSpec,
  at: string,
  fail: (message: string) => never,
): void => {
  const { ask, cancel, closed, from, kind, maxDays, steps } = column;
  if (closed !== undefined) {
    const isKnown = (day: unknown) => WEEKDAYS.some(name => name === day);
    if (!Array.isArray(closed) || !closed.every(isKnown)) {
      fail(
        `${at}.closed takes weekdays: ${listed(WEEKDAYS)}, e.g. closed: ["Mon"].`,
      );
    }
    if (new Set(closed).size === WEEKDAYS.length) {
      fail(`${at}.closed names every weekday, so no date is left.`);
    }
  }
  if (kind === "date" && from !== undefined) {
    const isDays = Number.isInteger(from) && Number(from) >= 0;
    if (!isDays && from !== "today" && from !== "tomorrow") {
      fail(
        `${at}.from is ${JSON.stringify(from)}. Use "today", "tomorrow" or a number of days ahead, e.g. 2.`,
      );
    }
    if (maxDays !== undefined && daysAhead(from) > maxDays) {
      fail(`${at}: from is after maxDays, so no date is left.`);
    }
  }
  if (kind === "datetime" && from !== undefined && from !== "now") {
    fail(`${at}.from is ${JSON.stringify(from)}. Use "now".`);
  }
  if (steps) {
    if (steps.length < 2) fail(`${at} needs at least two steps.`);
    const all = column.options ?? [];
    if (new Set(all).size < all.length) {
      fail(
        `${at} has a step twice${cancel === undefined ? "" : ", or `cancel` is one of them"}: ${listed(all)}.`,
      );
    }
  }
  if (
    ask === false &&
    kind !== "flag" &&
    column.default === undefined &&
    !column.optional
  ) {
    fail(
      `${at} is never asked for, so it needs a \`default\` or \`optional: true\`.`,
    );
  }
};

const refersTo = (
  tables: Record<string, { columns?: Record<string, ColumnSpec> }>,
  child: string,
  table: string,
): boolean =>
  Object.values(tables[child]?.columns ?? {}).some(
    column => column.table === table,
  );

/** Values that pick rows of a table, as in `ref(…, { where })`. */
const checkValues = (
  values: Record<string, unknown>,
  {
    at,
    columns,
    fail,
    table,
    withTimes = false,
  }: {
    at: string;
    columns: Record<string, ColumnSpec>;
    fail: (message: string) => never;
    table: string;
    /** Whether dates can be `"upcoming"` and `"past"`. */
    withTimes?: boolean;
  },
): void => {
  for (const [key, value] of Object.entries(values)) {
    if (withTimes && isWhen(columns[key], value)) continue;
    if (!WHERE_KINDS.includes(columns[key]?.kind)) {
      const isTime = withTimes && (columns[key]?.kind ?? "").startsWith("date");
      fail(
        isTime
          ? `${at}.${key} is ${JSON.stringify(value)}. Use "upcoming" or "past".`
          : `${at} names "${key}", which is not a choice(), steps(), flag() or int() column of ${table}.`,
      );
    }
    const { error } = columnSchema(key, columns[key], "").safeParse(value);
    if (error) fail(`${at}: ${error.issues[0]?.message ?? key}`);
  }
};

/** What an action changes in other rows: each name and value has to exist. */
const checkEffects = (
  also: FeatureEffects,
  {
    at,
    fail,
    table,
    tables,
  }: {
    at: string;
    fail: (message: string) => never;
    table: string;
    tables: Record<string, { columns: Record<string, ColumnSpec> }>;
  },
): void => {
  const { columns } = tables[table];
  for (const [name, effect] of Object.entries(also)) {
    const target = columns[name]?.kind === "ref" ? columns[name].table : name;
    const isRows = target === name;
    const reachable =
      !isRows ||
      refersTo(tables, name, table) ||
      (name === table &&
        Object.values(columns).some(({ kind }) => kind === "ref"));
    if (target === undefined || !reachable) {
      return fail(
        `${at}.${name} is neither a ref() column of ${table}, nor a table that refers to it, nor ${table} itself with a ref() its rows share.`,
      );
    }
    const values = (isRows ? effect.set : effect) as
      | Record<string, unknown>
      | undefined;
    if (!values || Object.keys(values).length === 0) {
      return fail(
        `${at}.${name} changes nothing. Write ${isRows ? "{ set: { status: … }, where: { … } }" : "{ status: … }"}.`,
      );
    }
    for (const [key, value] of Object.entries(values)) {
      const column = tables[target].columns[key];
      if (!column) {
        fail(
          `${at}.${name} sets "${key}", which is not a column of ${target}. Use one of: ${listed(Object.keys(tables[target].columns))}.`,
        );
      }
      const { error } = columnSchema(key, column, "").safeParse(value);
      if (error) fail(`${at}.${name}: ${error.issues[0]?.message ?? key}`);
    }
    if (!isRows) continue;
    checkValues((effect.where ?? {}) as Record<string, unknown>, {
      at: `${at}.${name}.where`,
      columns: tables[target].columns,
      fail,
      table: target,
    });
  }
};

/** What approving changes has to be something that can be taken back. */
const checkDecision = (
  { also = {}, by = "staff", when = {} }: DecisionRule,
  {
    at,
    fail,
    table,
    tables,
  }: Omit<Parameters<typeof checkEffects>[1], "at"> & { at: string },
): void => {
  const { columns } = tables[table];
  if (by !== "staff" && by !== "parentOwner") {
    fail(`${at}: by is "staff" or "parentOwner".`);
  }
  for (const [reference, values] of Object.entries(when || {})) {
    const target = columns[reference]?.table;
    if (columns[reference]?.kind !== "ref" || target === undefined) {
      return fail(
        `${at}.when names "${reference}", which is not a ref() column of ${table}. Write { group: { private: true } } for the values of the row it points at.`,
      );
    }
    checkValues(values, {
      at: `${at}.when.${reference}`,
      columns: tables[target].columns,
      fail,
      table: target,
    });
  }
  for (const [reference, values] of Object.entries(also)) {
    const { kind, where = {} } = columns[reference] ?? {};
    const missing = Object.keys(values).filter(key => !(key in where));
    if (kind !== "ref" || missing.length > 0) {
      fail(
        `${at}.also.${reference} needs ${reference}: ref("…", { where: { ${missing[0] ?? "status"}: … } }): what can be approved, and what undoing it goes back to.`,
      );
    }
  }
  checkEffects(also, {
    at: `${at}.also`,
    fail,
    table,
    tables,
  });
};

type Tables = Record<string, { columns?: Record<string, ColumnSpec> }>;

/** What a `ref()` or `cart()` says about the rows it chooses from. */
const checkParentColumns = (
  column: ColumnSpec,
  {
    at,
    fail,
    target,
  }: { at: string; fail: (message: string) => never; target: string },
  tables: Tables,
): void => {
  const columns = tables[target]?.columns ?? {};
  const named = (
    option: "by" | "price" | "stock" | "until",
    kinds: readonly ColumnSpec["kind"][],
    what: string,
  ) => {
    const key = column[option];
    if (key === undefined || kinds.includes(columns[key]?.kind)) return;
    fail(
      `${at}: ${option}: ${JSON.stringify(key)} must name a ${what} column of ${target}.`,
    );
  };
  named("until", ["date", "datetime"], "date() or datetime()");
  named("price", ["number", "int"], "number()");
  named("stock", ["int"], "int()");
  named("by", ["text"], "text({ unique: true })");
  if (column.by !== undefined && columns[column.by].unique !== true) {
    fail(
      `${at}: by: "${column.by}" has to say which row is meant, so make it text({ unique: true }) in ${target}.`,
    );
  }
};

/** What `max` counts, and what a member needs to have first. */
const checkReference = (
  { count, maxRows, needs, onDelete, optional }: ColumnSpec,
  {
    at,
    columns,
    fail,
    table,
    target,
  }: {
    at: string;
    columns: Record<string, ColumnSpec>;
    fail: (message: string) => never;
    table: string;
    target: string;
  },
  tables: Tables,
): void => {
  if (onDelete === "set null" && !optional) {
    fail(`${at}: onDelete "set null" empties the column, so make it optional.`);
  }
  if (count !== undefined) {
    if (columns[count]?.kind !== "int" || columns[count].optional) {
      fail(
        `${at}: count: "${count}" must name a required int() column of ${table}, like people: int({ min: 1 }).`,
      );
    }
    if (maxRows === undefined) fail(`${at}: count needs a max.`);
  }
  if (needs === undefined) return;
  const from = tables[needs.in]?.columns;
  const isAbout = Object.values(from ?? {}).some(
    column => column.table === target || column.of === target,
  );
  if (!from || !isAbout || needs.in === table) {
    return fail(
      `${at}: needs: "${needs.in}" must be another table with a ref("${target}") or a cart("${target}").`,
    );
  }
  checkValues(needs.where ?? {}, {
    at: `${at}.needs.where`,
    columns: from,
    fail,
    table: needs.in,
  });
};

/** The two columns of a booking's time, and what it is for. */
const checkOverlap = (
  { from, per, to }: { from: string; per?: string; to: string },
  {
    at,
    columns,
    fail,
  }: {
    at: string;
    columns: Record<string, ColumnSpec>;
    fail: (message: string) => never;
  },
): void => {
  const kinds = [from, to].map(key => columns[key]?.kind);
  if (
    kinds[0] !== kinds[1] ||
    (kinds[0] !== "date" && kinds[0] !== "datetime") ||
    [from, to].some(key => columns[key].optional)
  ) {
    fail(
      `${at}.noOverlap: from and to must name two required date() columns, or two datetime() ones, e.g. { from: "arrival", to: "departure" }.`,
    );
  }
  if (per !== undefined && columns[per]?.kind !== "ref") {
    fail(
      `${at}.noOverlap.per: "${per}" must name a ref() column, like the room that is booked.`,
    );
  }
};

/** Kinds the server can't work out: others are chosen, uploaded or moved on. */
const NEVER_COMPUTED: readonly ColumnKind[] = [
  "cart",
  "image",
  "member",
  "rating",
  "ref",
];

const NAMED = new Set(["headline", "name", "question", "subject", "title"]);

/** What a product is called on an order: its name, or its first short text. */
export const cartLineName = (
  { columns = {} }: { columns?: Record<string, ColumnSpec> },
  product: Readonly<Record<string, unknown>>,
): string => {
  const texts = Object.entries(columns).filter(
    ([, { kind, multiline, optional }]) =>
      kind === "text" && !multiline && !optional,
  );
  const [key] = texts.find(([name]) => NAMED.has(name)) ?? texts.at(0) ?? [];

  return key === undefined
    ? `#${String(product.id)}`
    : (product[key] as string);
};

/** Starting rows with what `compute` says, their references loaded. */
const computeSeed = (
  table: Pick<ResolvedFeatureTable, "columns" | "compute" | "name" | "seed">,
  tables: Record<
    string,
    { columns?: Record<string, ColumnSpec>; seed?: readonly object[] }
  >,
  fail: (message: string) => never,
): ResolvedFeatureTable["seed"] => {
  const { columns, compute, name, seed } = table;
  const keys = Object.keys(compute);
  if (keys.length === 0 && !Object.values(columns).some(({ of }) => of)) {
    return seed;
  }
  const today = todayIn("UTC");
  const seedOf = (target: string, index: unknown) => {
    const row = tables[target]?.seed?.[Number(index) - 1];

    return row && { ...row, id: Number(index), userId: null };
  };

  return seed.map((given, index) => {
    const at = `tables.${name}.seed[${String(index)}]`;
    const row: Record<string, unknown> = {};
    const filled: Record<string, FeatureSeedValue> = { ...given };
    for (const [key, column] of Object.entries(columns)) {
      const value =
        given[key] ??
        column.default ??
        (column.kind === "flag" && !column.optional ? false : null);
      if (column.kind === "ref") row[key] = seedOf(column.table ?? "", value);
      else if (column.kind === "date" && typeof value === "number") {
        row[key] = addDays(today, value);
      } else if (column.kind === "cart") {
        const lines = (Array.isArray(value) ? value : []).map(line => {
          const { id, quantity } = line as Pick<CartLine, "id" | "quantity">;
          const product = seedOf(column.of ?? "", id) as
            | Record<string, unknown>
            | undefined;
          if (!product) {
            return fail(
              `${at}: ${key} has a line with id ${String(id)}, and ${column.of ?? ""} has no such starting row.`,
            );
          }

          return {
            id,
            name: cartLineName(tables[column.of ?? ""], product),
            price:
              column.price === undefined
                ? null
                : Number(product[column.price] ?? 0),
            quantity,
          } satisfies CartLine;
        });
        row[key] = lines;
        filled[key] = lines;
      } else row[key] = value;
    }
    for (const key of keys) {
      if (given[key] !== undefined) continue;
      try {
        const value = roundedFor(
          columns[key],
          compute[key]({
            row: row as unknown as AnyFeatureRow,
            staff: true,
            today,
            user: {
              id: 0,
              name: typeof given.by === "string" ? given.by : "",
            },
          }),
        );
        row[key] = value;
        filled[key] = value as FeatureSeedValue;
      } catch (error) {
        fail(
          `${at}: compute.${key} failed: ${error instanceof Error ? error.message : String(error)}. Write ${key} in the row, or make the function work for it.`,
        );
      }
    }

    return filled;
  });
};

/**
 * Checks a declaration and fills in what it leaves out.
 *
 * @throws With the file, the property and the fix, for anything the engine
 * could not run.
 */
export const resolveFeature = (
  name: string,
  feature: unknown,
  /** Where it is declared, for the messages. */
  file = `src/features/${name}/server.ts`,
): ResolvedFeature => {
  const fail = (message: string): never => {
    throw new Error(`${file}: ${message}`);
  };

  if (!FEATURE_NAME.test(name) || RESERVED_FEATURES.has(name)) {
    throw new Error(
      `${file.replace(/\/server\.ts$/, "")}: a feature folder is its page's URL, so name it with lowercase letters, digits and single dashes, like "site-notes"${RESERVED_FEATURES.has(name) ? `. "${name}" is taken by VitNode` : ""}.`,
    );
  }
  if (typeof feature !== "object" || feature === null) {
    fail("needs `export default defineFeature({ … })`.");
  }
  const knownKeys = (value: object, keys: readonly string[], at: string) => {
    for (const key of Object.keys(value)) {
      if (keys.includes(key) || STORED_KEYS.includes(key)) continue;
      fail(`${at} has no option \`${key}\`. Use one of: ${listed(keys)}.`);
    }
  };
  knownKeys(feature as object, FEATURE_KEYS, "defineFeature");
  const { description, home, icon, nav, pages, tables, title } =
    feature as Partial<FeatureInput<FeatureTables>>;
  if (typeof title !== "string" || title.trim() === "") {
    fail('needs a `title`, e.g. title: "Ideas".');
  }
  if (icon !== undefined && !isSiteNavigationIconId(icon)) {
    fail(
      `icon ${JSON.stringify(icon)} does not exist. Use one of: ${listed(SITE_NAVIGATION_ICON_IDS)}.`,
    );
  }
  const names = Object.keys(tables ?? {});
  if (tables === undefined || names.length === 0) {
    return fail("needs at least one table in `tables`.");
  }

  // Every table's columns first: what follows refers to them.
  for (const [table, input] of Object.entries(tables)) {
    const at = `tables.${table}`;
    if (!IDENTIFIER.test(table)) {
      fail(`${at}: name tables in camelCase with letters and digits.`);
    }
    if (featureTableName(name, table).length > MAX_TABLE_NAME) {
      fail(
        `${at}: the database name "${featureTableName(name, table)}" is over ${String(MAX_TABLE_NAME)} characters. Shorten the folder's or the table's name.`,
      );
    }
    if (Object.keys(input.columns ?? {}).length === 0) {
      fail(`${at} needs \`columns\`, e.g. columns: { title: text() }.`);
    }
    knownKeys(input, TABLE_KEYS, at);

    for (const [key, column] of Object.entries(input.columns)) {
      const columnAt = `${at}.columns.${key}`;
      if (RESERVED_COLUMNS.has(key)) {
        fail(
          `${columnAt}: every row already has \`${key}\`. Remove the column, or give it another name.`,
        );
      }
      if (!IDENTIFIER.test(key)) {
        fail(`${columnAt}: name columns in camelCase with letters and digits.`);
      }
      if (names.includes(key)) {
        fail(
          `${columnAt} has the name of a table. Rows already list the rows that refer to them as \`row.${key}\`, so name the column in the singular.`,
        );
      }
      if (typeof column !== "object" || !("kind" in column)) {
        return fail(
          `${columnAt} is not a column. Use text(), choice([…]), int(), number(), rating(), image(), date(), datetime(), flag(), member(), ref("table") or cart("table").`,
        );
      }
      knownKeys(
        column,
        column.steps
          ? STEPS_KEYS
          : [...COMMON_KEYS, ...COLUMN_KEYS[column.kind]],
        columnAt,
      );
      checkColumn(column, columnAt, fail);
      if (
        column.currency !== undefined &&
        !/^[A-Z]{3}$/.test(column.currency)
      ) {
        fail(
          `${columnAt} has the currency "${column.currency}". Use its three-letter code, e.g. "EUR".`,
        );
      }
      if (column.kind === "choice") {
        if (!column.options?.length) fail(`${columnAt} needs choices.`);
        const { default: preset, options = [] } = column;
        if (preset !== undefined && !options.includes(String(preset))) {
          fail(
            `${columnAt}: the default ${JSON.stringify(preset)} is not one of ${listed(options)}.`,
          );
        }
      }
      const wrongSlot = slotProblem(column, input.columns, tables);
      if (wrongSlot !== undefined) fail(`${columnAt}${wrongSlot}`);
      if (column.kind === "ref") {
        const target =
          column.table === undefined ? undefined : tables[column.table];
        if (!target) {
          return fail(
            `${columnAt} refers to "${column.table ?? ""}", which is not a table of this feature. Use one of: ${listed(names)}.`,
          );
        }
        if (
          typeof column.maxRows === "string" &&
          target.columns[column.maxRows]?.kind !== "int"
        ) {
          fail(
            `${columnAt}: max: "${column.maxRows}" must name an int() column of ${column.table ?? ""}.`,
          );
        }
        checkValues(column.where ?? {}, {
          at: `${columnAt}.where`,
          columns: target.columns,
          fail,
          table: column.table ?? "",
        });
        if (typeof column.oncePerUser === "string") {
          const shared = target.columns[column.oncePerUser];
          if (shared?.kind !== "ref" || shared.optional) {
            fail(
              `${columnAt}: oncePerUser: "${column.oncePerUser}" must name a required ref() column of ${column.table ?? ""}.`,
            );
          }
        }
        const place = { at: columnAt, fail, target: column.table ?? "" };
        checkParentColumns(column, place, tables);
        checkReference(
          column,
          { ...place, columns: input.columns, table },
          tables,
        );
      }
      if (column.kind === "cart") {
        const products = tables[column.of ?? ""];
        if (!products || column.of === table) {
          return fail(
            `${columnAt}: cart("${column.of ?? ""}") must name another table of this feature: ${listed(names.filter(other => other !== table))}.`,
          );
        }
        checkParentColumns(
          column,
          { at: columnAt, fail, target: column.of ?? "" },
          tables,
        );
        checkValues(column.where ?? {}, {
          at: `${columnAt}.where`,
          columns: products.columns,
          fail,
          table: column.of ?? "",
        });
      }
    }
  }

  const resolved = new Map<string, ResolvedFeatureTable>();
  /** What is ordered through a cart. */
  const inCarts = new Set(
    Object.values(tables).flatMap(({ columns }) =>
      Object.values(columns).flatMap(({ of }) => of ?? []),
    ),
  );
  for (const [table, input] of Object.entries(tables)) {
    const at = `tables.${table}`;
    const compute = (input.compute ?? {}) as Record<string, FeatureCompute>;
    for (const [key, work] of Object.entries(compute)) {
      const column = (input.columns as Record<string, ColumnSpec>)[key];
      if (!column) {
        return fail(
          `${at}.compute names "${key}", which is not a column. Add it to columns, e.g. ${key}: number({ currency: "EUR" }).`,
        );
      }
      if (typeof work !== "function") {
        fail(`${at}.compute.${key} is a function: ({ row }) => row.… * 2.`);
      }
      if (NEVER_COMPUTED.includes(column.kind) || column.steps) {
        fail(`${at}.compute.${key} can’t be a ${column.kind}() column.`);
      }
    }
    const columns = Object.fromEntries(
      Object.entries(input.columns as Record<string, ColumnSpec>).map(
        ([key, column]) => [
          key,
          key in compute
            ? { ...column, computed: true }
            : column.slot && column.label === undefined
              ? { ...column, label: slotLabel(key) }
              : column,
        ],
      ),
    );
    if (
      Object.values(columns).filter(({ kind }) => kind === "cart").length > 1
    ) {
      fail(`${at}: one cart() for each table.`);
    }
    if (input.noOverlap !== undefined) {
      checkOverlap(input.noOverlap, { at, columns, fail });
    }
    for (const [key, { decision }] of Object.entries(columns)) {
      if (!decision) continue;
      checkDecision(decision, {
        at: `${at}.columns.${key}`,
        fail,
        table,
        tables,
      });
    }
    const knownColumn = (key: string, property: string) => {
      if (key in columns) return;
      fail(
        `${at}.${property} names "${key}", which is not a column. Use one of: ${listed(Object.keys(columns))}.`,
      );
    };

    const placeOf = (rule: string) => ({
      at: `${at}.${rule}`,
      fail,
      table,
      tables,
    });
    if (input.read === undefined) {
      fail(
        `${at}.read must say who sees the rows, e.g. "everyone", "member", "owner" or "staff".`,
      );
    }
    const read = resolveRead(input.read, placeOf("read"));
    for (const [key, value] of [read, ...read.others].flatMap(({ where }) =>
      Object.entries(where),
    )) {
      knownColumn(key, "read.where");
      const target = columns[key].table;
      if (typeof value !== "object" || value === null) continue;
      if (target === undefined) {
        return fail(
          `${at}.read.where.${key} is a list of values, and ${key} is no ref().`,
        );
      }
      checkValues(value as Record<string, unknown>, {
        at: `${at}.read.where.${key}`,
        columns: tables[target].columns,
        fail,
        table: target,
      });
    }
    // Who decides has to see what waits for them.
    if (
      Object.values(columns).some(
        ({ decision }) => decision?.by === "parentOwner",
      )
    ) {
      read.others.push({ by: "parentOwner", people: [], where: {} });
    }

    const guests = input.create === "everyone";
    if (
      guests &&
      [read, ...read.others].some(({ by }) => by !== "staff" && by !== "owner")
    ) {
      fail(
        `${at}.create: "everyone" includes guests, whose rows only staff should see. Use read: "staff", or create: "member".`,
      );
    }
    const create = ruleOf(guests ? "member" : input.create, placeOf("create"));
    const refers = Object.values(columns).some(({ kind }) => kind === "ref");
    if (create.by === "owner" || (create.by === "parentOwner" && !refers)) {
      fail(
        `${at}.create: nobody owns a row before it exists. Use "member" or "staff"${refers ? ', or "parentOwner" for the author of the row it refers to' : ""}.`,
      );
    }
    for (const person of create.people ?? []) {
      if (person.kind === "table" && person.at?.length !== 0) continue;
      fail(
        `${at}.create: nobody belongs to a row of ${table} before it exists. Use "member" or "staff".`,
      );
    }
    const update = ruleOf(input.update, placeOf("update"));
    for (const key of update.fields ?? []) knownColumn(key, "update.fields");
    for (const [action, rule] of Object.entries(input.actions ?? {})) {
      if (!IDENTIFIER.test(action)) {
        fail(`${at}.actions.${action}: name actions in camelCase.`);
      }
      if (["create", "remove", "update"].includes(action)) {
        fail(
          `${at}.actions.${action}: use the table's own \`${action}\`, or another name.`,
        );
      }
      if (typeof rule.set !== "function") {
        for (const key of Object.keys(rule.set ?? {})) {
          knownColumn(key, `actions.${action}.set`);
        }
      }
      checkEffects((rule.also ?? {}) as FeatureEffects, {
        at: `${at}.actions.${action}.also`,
        fail,
        table,
        tables,
      });
    }
    for (const key of input.unique ?? []) {
      if (key !== "user") knownColumn(key, "unique");
    }
    for (const [index, row] of (input.seed ?? []).entries()) {
      for (const key of Object.keys(row)) {
        if (key !== "by") knownColumn(key, "seed");
      }
      for (const [key, column] of Object.entries(input.columns)) {
        const value = (row as Record<string, unknown>)[key];
        if (
          value === undefined &&
          (column.default !== undefined || column.kind === "flag")
        ) {
          continue;
        }
        if (value === undefined && key in compute) continue;
        if (isRelative(column, value)) continue;
        if (column.kind === "member" && typeof value === "string") continue;
        const { closed: _, from: __, maxDays: ___, ...timeless } = column;
        const { error } = columnSchema(key, timeless, "").safeParse(
          value ?? (column.optional === true ? null : undefined),
        );
        if (
          column.kind === "image" &&
          value !== undefined &&
          value !== null &&
          !isStartingPicture(value)
        ) {
          fail(
            `${at}.seed[${String(index)}]: ${key} is ${JSON.stringify(value)}. Use an icon name like "bicycle", an emoji, or a file of public/ like "/bikes/red.webp".`,
          );
        }
        if (error) {
          fail(
            `${at}.seed[${String(index)}]: ${error.issues[0]?.message ?? key}${SEED_HINT[column.kind] ?? ""}`,
          );
        }
      }
    }

    const joined =
      input.authorJoins === undefined ? undefined : tables[input.authorJoins];
    if (input.authorJoins !== undefined) {
      const others = Object.values(joined?.columns ?? {}).filter(
        column => column.table !== table && column.kind !== "member",
      );
      const refersBack = Object.values(joined?.columns ?? {}).some(
        column => column.table === table,
      );
      if (
        !refersBack ||
        others.some(column => !column.optional && column.default === undefined)
      ) {
        fail(
          `${at}.authorJoins: "${input.authorJoins}" must be a table with a ref("${table}") and no other required column.`,
        );
      }
    }

    // Appointments are read in the order they come.
    const slotKey = slotOf({ columns })?.key;
    const sorts: readonly string[] =
      typeof input.order === "string"
        ? [input.order]
        : (input.order ?? [slotKey ? `-${slotKey}` : "-createdAt"]);
    if (sorts.length === 0) fail(`${at}.order is empty. Leave it out.`);
    for (const sort of sorts) {
      const by = sort.replace(/^-/, "");
      if (by === "createdAt" || by in columns || refersTo(tables, by, table)) {
        continue;
      }
      fail(
        `${at}.order: "${sort}" is neither a column of ${table} nor a table that refers to it.`,
      );
    }
    if (input.winner !== undefined) {
      if (!refersTo(tables, input.winner.of, table)) {
        fail(
          `${at}.winner.of: "${input.winner.of}" is not a table with a ref("${table}").`,
        );
      }
      const [first = ""] = [tables[input.winner.of].order ?? ""].flat();
      if (["", "createdAt"].includes(first.replace(/^-/, ""))) {
        fail(
          `${at}.winner needs to know who is first: give ${input.winner.of} an order, e.g. order: "-votes".`,
        );
      }
      for (const key of Object.keys(input.winner.when)) {
        knownColumn(key, "winner.when");
      }
    }

    if (
      input.notify !== undefined &&
      !["parentOwner", "staff"].includes(input.notify)
    ) {
      fail(`${at}.notify is "parentOwner" or "staff".`);
    }
    if (input.check !== undefined && typeof input.check !== "function") {
      fail(`${at}.check is a function: ({ row }) => row.… || "What is wrong".`);
    }
    const remove = ruleOf(input.remove, placeOf("remove"));
    const { actions, steps } = withStepActions(
      columns,
      Object.fromEntries(
        Object.entries(input.actions ?? {}).map(([action, rule]) => [
          action,
          ruleOf(
            rule,
            placeOf(`actions.${action}.by`),
          ) as unknown as ResolvedAction,
        ]),
      ),
      {
        labels: input.labels ?? {},
        table,
        locked: Object.entries({ remove, update }).flatMap(
          ([rule, { by, if: own }]) =>
            by === "staff" || own ? [] : [rule as "remove" | "update"],
        ),
      },
    );

    resolved.set(table, {
      ...(input.authorJoins === undefined
        ? {}
        : { authorJoins: input.authorJoins }),
      ...(input.check === undefined
        ? {}
        : { check: input.check as ResolvedFeatureTable["check"] }),
      actions,
      columns,
      compute,
      create,
      guests,
      labels: input.labels ?? {},
      name: table,
      ...(input.noOverlap === undefined ? {} : { noOverlap: input.noOverlap }),
      ...(input.notify === undefined ? {} : { notify: input.notify }),
      order: {
        by: sorts[0].replace(/^-/, ""),
        descending: sorts[0].startsWith("-"),
      },
      ordered: input.order !== undefined,
      read,
      remove,
      rowPages: input.rowPages ?? inCarts.has(table),
      seed: computeSeed(
        {
          columns,
          compute,
          name: table,
          seed: (input.seed ?? []) as ResolvedFeatureTable["seed"],
        },
        tables,
        fail,
      ),
      sorts,
      steps,
      unique: input.unique ?? [],
      update,
      ...(input.winner === undefined ? {} : { winner: input.winner }),
    });
  }

  for (const { authorJoins, name: started, remove } of resolved.values()) {
    const joined = authorJoins === undefined ? null : resolved.get(authorJoins);
    // Somebody who can't delete what they started has to be able to leave it.
    if (!joined || joined.remove.if || remove.by !== "owner") continue;
    const key = Object.keys(joined.columns).find(
      column => joined.columns[column].table === started,
    );
    if (key) joined.remove = keepsItsAuthor(joined.remove, key);
  }
  // Who was let in can leave again, and be taken out.
  const joined = new Set([
    ...[...resolved.values()].map(({ authorJoins }) => authorJoins),
    ...peopleSources({ tables: resolved }).map(source => source.table),
  ]);
  for (const table of resolved.values()) {
    if (joined.has(table.name)) {
      table.steps = table.steps.map(step => ({
        ...step,
        locked: step.locked.filter(rule => rule !== "remove"),
      }));
    }
    for (const rule of table.steps[0]?.locked ?? []) {
      table[rule] = closedAfterFirstStep(
        table[rule],
        table.columns,
        table.steps,
      );
    }
  }

  for (const table of resolved.values()) {
    const slot = slotOf(table);
    if (!slot) continue;
    const { key, rule: times } = slot;
    for (const rule of ["remove", "update"] as const) {
      if (table[rule].by === "staff" && !table[rule].people) continue;
      table[rule] = {
        ...table[rule],
        if: beforeItsTime(key, times, table[rule].if),
      };
    }
    for (const { cancel } of table.steps) {
      if (cancel === undefined) continue;
      const action = table.actions[cancel];
      table.actions = {
        ...table.actions,
        [cancel]: { ...action, if: beforeItsTime(key, times, action.if) },
      };
    }
  }

  const resolveHome = (input: FeatureHomeInput<FeatureTables>) => {
    knownKeys(input, HOME_KEYS, "home");
    const table = resolved.get(input.table);
    if (!table) {
      return fail(
        `home.table is "${input.table}". Use one of: ${listed(names)}.`,
      );
    }
    if (isStaffOnly(table.read)) {
      fail(
        `home.table: only staff read ${table.name}, so nobody would see it.`,
      );
    }
    const { limit = 3, title: heading, where = {} } = input;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_HOME_ROWS) {
      fail(`home.limit is a number from 1 to ${String(MAX_HOME_ROWS)}.`);
    }
    checkValues(where, {
      at: "home.where",
      columns: table.columns,
      fail,
      table: table.name,
      withTimes: true,
    });

    return {
      limit,
      table: table.name,
      ...(heading === undefined ? {} : { title: heading }),
      where,
    };
  };

  return {
    ...(description === undefined ? {} : { description }),
    ...(home === undefined
      ? {}
      : { home: home === false ? null : resolveHome(home) }),
    ...(icon === undefined ? {} : { icon }),
    name,
    nav: nav !== false,
    pages: Object.entries(pages ?? {}).map(([page, input]) => {
      const at = `pages.${page}`;
      if (!PAGE_NAME.test(page)) {
        fail(
          `${at}: a page's name is the end of its URL, so use lowercase letters, digits and single dashes, like "found-a-home".`,
        );
      }
      knownKeys(input, PAGE_KEYS, at);
      if (!input.title) fail(`${at} needs a \`title\`.`);
      const table = resolved.get(input.table);
      if (!table) {
        return fail(
          `${at}.table is "${input.table}". Use one of: ${listed(names)}.`,
        );
      }
      const { where = {} } = input;
      checkValues(where, {
        at: `${at}.where`,
        columns: table.columns,
        fail,
        table: input.table,
        withTimes: true,
      });

      return {
        ...(input.description === undefined
          ? {}
          : { description: input.description }),
        name: page,
        nav: input.nav === true,
        table: input.table,
        title: input.title,
        where,
      };
    }),
    tables: resolved,
    title: title ?? name,
  };
};

/** The columns of `table` that refer to another table, with their keys. */
export const referencesOf = (
  table: ResolvedFeatureTable,
): { column: ColumnSpec; key: string; table: string }[] =>
  Object.entries(table.columns).flatMap(([key, column]) =>
    column.kind === "ref" && column.table !== undefined
      ? [{ column, key, table: column.table }]
      : [],
  );

/** The tables whose rows refer to `table`, each with the column that does. */
export const childrenOf = (
  feature: ResolvedFeature,
  table: string,
): { column: ColumnSpec; key: string; table: ResolvedFeatureTable }[] =>
  [...feature.tables.values()].flatMap(child => {
    const reference = referencesOf(child).find(entry => entry.table === table);

    return reference
      ? [{ column: reference.column, key: reference.key, table: child }]
      : [];
  });

/** The table's `cart()` column, if it has one. */
export const cartOf = ({
  columns,
}: Pick<ResolvedFeatureTable, "columns">):
  | undefined
  | { column: ColumnSpec; key: string; of: string } =>
  Object.entries(columns).flatMap(([key, column]) =>
    column.kind === "cart" && column.of !== undefined
      ? [{ column, key, of: column.of }]
      : [],
  )[0];

/** Columns that stay as they were when the row was added. */
export const isFixed = ({ by, kind }: ColumnSpec): boolean =>
  kind === "cart" || by !== undefined;

/** Whether a form is told what the server would work out, before it is sent. */
export const hasPreview = (
  table: Pick<ResolvedFeatureTable, "columns" | "compute">,
): boolean =>
  Object.keys(table.compute).length > 0 ||
  Object.values(table.columns).some(isFixed);

/** Values of a plain `choice` that mean it, whatever their capitals. */
const CALLED_OFF = /^(?:cancell?ed|refunded|rejected)$/i;

/** The values that call a row off: what it took is free again. */
export const calledOffValues = ({
  columns,
}: Pick<ResolvedFeatureTable, "columns">): { key: string; value: string }[] =>
  Object.entries(columns).flatMap(
    ([key, { cancel, decision, kind, options = [], steps }]) => {
      const value = decision ? steps?.[2] : cancel;
      const values =
        value !== undefined
          ? [value]
          : kind === "choice" && !steps
            ? options.filter(option => CALLED_OFF.test(option))
            : [];

      return values.map(called => ({ key, value: called }));
    },
  );

/** Whether a row was cancelled or rejected. */
export const isCalledOff = (
  table: Pick<ResolvedFeatureTable, "columns">,
  row: Readonly<Record<string, unknown>>,
): boolean =>
  calledOffValues(table).some(({ key, value }) => row[key] === value);

/** What a new row has before anybody fills in a form. */
export const defaultsOf = ({
  columns,
}: Pick<ResolvedFeatureTable, "columns">): Record<
  string,
  boolean | number | string
> =>
  Object.fromEntries(
    Object.entries(columns).flatMap(([key, column]) => {
      const value =
        column.default ?? (column.kind === "flag" ? false : undefined);

      return value === undefined ? [] : [[key, value]];
    }),
  );

/** A column's name in forms and messages. */
export const columnLabel = (key: string, column: ColumnSpec): string =>
  column.label ?? humanize(key);

/** What a row starts with, and nobody is asked for, once it has a default. */
const STARTS_WITH_DEFAULT: ReadonlySet<ColumnSpec["kind"]> = new Set([
  "choice",
  "date",
  "datetime",
  "flag",
]);

/**
 * Whether members fill the column in when they add a row. A choice, flag or
 * day with a default is a state the row starts in, and so is any column with a
 * default that only staff may edit; the server fills those, and refuses a
 * member who sends one. Staff are asked for all of them, filled in already,
 * except a `steps` column, which only its buttons change.
 */
export const isCreateField = (
  { create, update }: Pick<ResolvedFeatureTable, "create" | "update">,
  key: string,
  { ask, computed, default: value, kind, steps }: ColumnSpec,
): boolean => {
  if (steps || computed) return false;
  if (ask !== undefined) return ask;
  if (create.by === "staff") return true;
  if (value === undefined) return true;

  return (
    !STARTS_WITH_DEFAULT.has(kind) &&
    !(update.by === "staff" && update.fields?.includes(key))
  );
};
