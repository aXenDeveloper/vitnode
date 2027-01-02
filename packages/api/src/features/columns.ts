/** How a column is stored, checked and edited. */
export type ColumnKind =
  | "cart"
  | "choice"
  | "date"
  | "datetime"
  | "flag"
  | "image"
  | "int"
  | "member"
  | "number"
  | "rating"
  | "ref"
  | "text";

/** What every column builder accepts. */
export interface ColumnOptions {
  /** Whether members fill it in when they add a row. Only needed to overrule what its `default` says. */
  ask?: boolean;
  /** Shown under the form field. */
  hint?: string;
  /** The form label and the name in error messages. Made from the column's key when left out. */
  label?: string;
  /** May be left empty; the value is then `null`. */
  optional?: boolean;
}

/** The earliest day or moment a date column accepts; a number counts days from today. */
export type DateFrom = "now" | "today" | "tomorrow" | number;

/** The days of a week as `closed` names them, Sunday first. */
export const WEEKDAYS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

/** From when until when, `"09:00-18:00"`. */
type Hours = `${string}:${string}-${string}:${string}`;

/** How long before, `"2 days"` or `"12 hours"`. */
export type TimeBefore = `${number} ${"day" | "days" | "hour" | "hours"}`;

/** Which times a {@link slot} offers. */
export interface SlotRule {
  /**
   * How long before it the member may still cancel, delete or change it, e.g.
   * `"2 days"`; until it starts unless set. Staff always can.
   */
  cancelBefore?: TimeBefore;
  /**
   * A table with the times that are taken out, such as a holiday: a `date()`
   * for a whole day, or the first two `datetime()` columns as from and to.
   */
  closed?: string;
  /** Minutes between two times to choose from, 30 unless set. */
  every?: number;
  /**
   * Minutes it takes: a number, an `int` column of this table, or one of what
   * a `ref` points at, `"service.minutes"`.
   */
  lasts: number | string;
  /**
   * When it is open, in the site's time zone. Days left out are closed, and a
   * list has a break: `{ "Mon-Fri": ["09:00-12:00", "13:00-18:00"], Sat: "09:00-14:00" }`.
   */
  open: Readonly<
    Partial<Record<`${Weekday}-${Weekday}` | Weekday, Hours | readonly Hours[]>>
  >;
  /** A `ref` column such as the stylist: each one has times of their own. */
  per?: string;
}

/** What a `decision()` column does besides changing its own value. */
export interface DecisionRule {
  /**
   * What approving changes in the rows this one points at, by the name of the
   * `ref` column.
   */
  also?: Readonly<Record<string, RefWhere>>;
  by?: "parentOwner" | "staff";
  labels?: { approve?: string; reject?: string; reopen?: string };
  /**
   * When somebody has to decide at all, by the values of the row it is for:
   * `{ group: { private: true } }`. Everything else is approved right away, and
   * with `false` everything is, until somebody takes it back.
   */
  when?: false | Readonly<Record<string, RefWhere>>;
}

/** The values a parent needs to be chosen, e.g. `{ available: true }`. */
export type RefWhere = Readonly<Record<string, boolean | number | string>>;

/** One product of a {@link cart}, as it was when the row was added. */
export interface CartLine {
  /** The id of the row it was. */
  id: number;
  name: string;
  /** What one cost, `null` for a cart without `price`. */
  price: null | number;
  quantity: number;
}

/** The own row a member needs before they may add one, see `ref(…, { needs })`. */
export interface RefNeeds {
  /** The table it is in. */
  in: string;
  /** Only one with these values counts, e.g. `{ status: "delivered" }`. */
  where?: RefWhere;
}

/** What the lines of a {@link cart} cost together. */
export const sum = (lines: readonly CartLine[]): number =>
  lines.reduce(
    // In hundred-thousandths, so that 0.1 + 0.2 is 0.3.
    (total, { price, quantity }) =>
      total + Math.round((price ?? 0) * 100_000) * quantity,
    0,
  ) / 100_000;

/**
 * A column as plain data: what the database, the server checks and the form
 * are all made from. Made by {@link text}, {@link choice} and the other
 * builders.
 */
export interface ColumnSpec extends ColumnOptions {
  /** `ref`: the text column of the parent that members type to choose it. */
  by?: string;
  /** `choice` made by `steps()`: the value that calls a row off. */
  cancel?: string;
  /** `date`: weekdays nobody can pick. */
  closed?: readonly Weekday[];
  /** Worked out by the table's `compute`, so nobody is asked for it. */
  computed?: boolean;
  /** `ref`: the `int` column that says how many places of `maxRows` a row takes. */
  count?: string;
  /** What a new row has unless the form says otherwise. */
  default?: boolean | number | string;
  /** `date`, `datetime`: the earliest value a write accepts. */
  from?: DateFrom;
  kind: ColumnKind;
  /** `text`: characters. `int`, `number`: the largest value. */
  max?: number;
  /** `date`, `datetime`: how many days ahead a write accepts. */
  maxDays?: number;
  /** `ref`: how many rows may point at one parent, or the parent's column that says so. */
  maxRows?: number | string;
  min?: number;
  /** `text`: edited in a multi-line box. */
  multiline?: boolean;
  /** `ref`: what the member needs in another table for the same parent. */
  needs?: RefNeeds;
  /** `cart`: the table its lines are rows of. */
  of?: string;
  /**
   * `ref`: each member may add one row per parent, or with the name of a `ref`
   * column of the parent, one per row that one points at.
   */
  oncePerUser?: boolean | string;
  /** `ref`: what deleting the parent does to these rows. */
  onDelete?: "cascade" | "restrict" | "set null";
  /** `ref`: `true` for only their own rows, `false` for only those of others. */
  own?: boolean;
  /** `choice`: every value. */
  options?: readonly string[];
  /** `datetime` made by `slot()`: which times there are to choose from. */
  slot?: SlotRule;
  /** `number`: the currency it is shown in, e.g. `"EUR"`. */
  currency?: string;
  /** `number`: digits after the decimal point. */
  decimals?: number;
  /** `choice` made by `decision()`: who decides, and what approving changes. */
  decision?: DecisionRule;
  /** `cart`: the `number` column of a line's row with its price. */
  price?: string;
  /** `cart`: the `int` column with how many are left. */
  stock?: string;
  /**
   * `choice` made by `steps()` or `decision()`: the values its buttons lead
   * through, in order, without `cancel`.
   */
  steps?: readonly string[];
  /** `ref`: the table this column points at. */
  table?: string;
  /** No two rows may share the value. */
  unique?: boolean;
  /** `ref`, `cart`: the date column of the parent after which it can't be chosen. */
  until?: string;
  /** `ref`, `cart`: the values a parent needs to be chosen. */
  where?: RefWhere;
}

declare const columnSeed: unique symbol;
declare const columnValue: unique symbol;
declare const columnTarget: unique symbol;

/**
 * A {@link ColumnSpec} that carries the type of its value, of its target table,
 * and of what a starting row may hold besides a value.
 */
export interface Column<
  Value = unknown,
  Target extends string = string,
  Seed = unknown,
> extends ColumnSpec {
  readonly [columnSeed]?: Seed;
  readonly [columnTarget]?: Target;
  readonly [columnValue]?: Value;
}

type Nullable<Value, Options> = Options extends { optional: true }
  ? null | Value
  : Value;

/** Text of at most `max` characters, 200 unless set. */
export const text = <const Options extends TextOptions>(
  options?: Options,
): Column<Nullable<string, Options>, never> => ({
  max: 200,
  ...options,
  kind: "text",
});

interface TextOptions extends ColumnOptions {
  /**
   * What the form starts with, and what rows get that exist when the column is
   * added. With `""` members still have to fill it in.
   */
  default?: string;
  max?: number;
  min?: number;
  /** A multi-line box instead of one line. */
  multiline?: boolean;
  /** No two rows may have the same text. */
  unique?: boolean;
}

/**
 * One of a few values. Add a value any time: the database needs no migration.
 * With a `default` it is the row's state: it starts there, staff or an action
 * change it, and members are not asked for it (unless `ask: true`).
 */
export const choice = <
  const Value extends string,
  const Options extends ColumnOptions & { default?: NoInfer<Value> },
>(
  values: readonly Value[],
  options?: Options,
): Column<Nullable<Value, Options>, never> => ({
  ...options,
  kind: "choice",
  options: values,
});

interface StepsOptions<Cancel extends string> extends Pick<
  ColumnOptions,
  "label"
> {
  /**
   * The value of a row that was called off, e.g. `"cancelled"`. Adds a button
   * for it: for the row's author in the first step, for staff until the last.
   */
  cancel?: Cancel | false;
}

/**
 * What a row goes through, in this order. It starts at the first step, and
 * staff get a button for the next one. Once it has left the first step, its
 * author can't edit or delete it any more, unless those rules have an `if`.
 *
 * @example
 * ```ts
 * status: steps(["new", "confirmed", "ready", "collected"], { cancel: "cancelled" }),
 * ```
 */
export const steps = <
  const Step extends string,
  const Cancel extends string = never,
>(
  values: readonly Step[],
  { cancel, ...options }: StepsOptions<Cancel> = {},
): Column<Cancel | Step, never> => ({
  ...options,
  ...(cancel ? { cancel } : {}),
  default: values[0],
  kind: "choice",
  options: [...values, ...(cancel ? [cancel] : [])],
  steps: values,
});

interface DecisionOptions<Value extends string>
  extends DecisionRule, Pick<ColumnOptions, "label"> {
  /** Other words for waiting, approved and rejected, in this order. */
  values?: readonly [waiting: Value, approved: Value, rejected: Value];
}

/**
 * Whether something members sent is approved: an application, an offer, a
 * request to join. It waits at first, and staff, or the author of the row it
 * is for, get buttons to approve it, to reject it and to take an approval back.
 * While it waits, its author can edit and delete it.
 *
 * With `also`, approving takes what the row points at: it gets these values,
 * and the others that wait for the same one are rejected. Its `ref` needs a
 * `where`, which is what taking the approval back restores.
 *
 * @example
 * ```ts
 * bike: ref("bikes", { where: { status: "for sale" } }),
 * status: decision({ also: { bike: { status: "sold" } } }),
 * ```
 */
export const decision = <
  const Value extends string = "approved" | "rejected" | "waiting",
>({
  also,
  by,
  label,
  labels,
  when,
  values = ["waiting", "approved", "rejected"] as unknown as readonly [
    Value,
    Value,
    Value,
  ],
}: DecisionOptions<Value> = {}): Column<Value, never> => ({
  ...(label === undefined ? {} : { label }),
  decision: {
    ...(also === undefined ? {} : { also }),
    ...(by === undefined ? {} : { by }),
    ...(labels === undefined ? {} : { labels }),
    ...(when === undefined ? {} : { when }),
  },
  default: values[0],
  kind: "choice",
  options: values,
  steps: values,
});

/**
 * A picture. Members upload one in the form, staff too; the value a row has is
 * its URL. In `seed` it is an icon name like `"bicycle"`, an emoji, or a file
 * of `public/` like `"/bikes/red.webp"`.
 */
export const image = <const Options extends ColumnOptions>(
  options?: Options,
): Column<Nullable<string, Options>, never> => ({ ...options, kind: "image" });

/**
 * One to five stars. In a table that refers to another one, that one's rows
 * show the average, and `order: "-reviews"` puts the best rated first.
 */
export const rating = <const Options extends ColumnOptions>(
  options?: Options,
): Column<Nullable<number, Options>, never> => ({
  max: 5,
  min: 1,
  ...options,
  kind: "rating",
});

interface RangeOptions extends ColumnOptions {
  default?: number;
  max?: number;
  min?: number;
}

/** A whole number. */
export const int = <const Options extends RangeOptions>(
  options?: Options,
): Column<Nullable<number, Options>, never> => ({ ...options, kind: "int" });

/** A number with decimals, two unless set, stored exactly. For prices and measures. */
export const number = <
  const Options extends RangeOptions & {
    /** Shown as money, e.g. `"EUR"`. */
    currency?: string;
    decimals?: number;
  },
>(
  options?: Options,
): Column<Nullable<number, Options>, never> => ({
  decimals: 2,
  ...options,
  kind: "number",
});

/** Yes or no. With a `default`, the row's state, as in {@link choice}. */
export const flag = <
  const Options extends Omit<ColumnOptions, "optional"> & { default?: boolean },
>(
  options?: Options,
): Column<boolean, never> => ({ ...options, kind: "flag" });

interface DateOptions<From extends DateFrom> extends ColumnOptions {
  /**
   * Refuses earlier values, on the server too. Counted in the site's time zone;
   * for a `date`, a number is how many days ahead it has to be at least.
   */
  from?: From;
  /** Refuses values more than this many days ahead. */
  maxDays?: number;
}

/**
 * A calendar day, as a `"2026-12-31"` string. In `seed`, a number is that many
 * days after the row is written.
 */
export const date = <
  const Options extends DateOptions<"today" | "tomorrow" | number> & {
    /** Weekdays nobody can pick, e.g. `["Mon"]`. */
    closed?: readonly Weekday[];
  },
>(
  options?: Options,
): Column<Nullable<string, Options>, never, number> => ({
  ...options,
  kind: "date",
});

/**
 * A moment, as an ISO string. In `seed`, `"+2 18:00"` is that time, two days
 * after the row is written.
 */
export const datetime = <const Options extends DateOptions<"now">>(
  options?: Options,
): Column<Nullable<string, Options>, never> => ({
  ...options,
  kind: "datetime",
});

interface SlotOptions
  extends Omit<ColumnOptions, "ask" | "optional">, SlotRule {
  /** How many days ahead it can be booked, 60 unless set. */
  maxDays?: number;
}

/**
 * A time to book: members pick a day, then one of its free times. A time is
 * free when it is open, nobody has it and nothing in `closed` covers it; the
 * server checks again under a lock. What is cancelled or deleted is free again.
 *
 * @example
 * ```ts
 * appointments: {
 *   columns: {
 *     service: ref("services"),
 *     at: slot({
 *       open: { "Tue-Fri": "09:00-18:00", Sat: "09:00-14:00" },
 *       lasts: "service.minutes",
 *       closed: "timeOff",
 *       cancelBefore: "2 days",
 *     }),
 *     status: steps(["booked", "done"], { cancel: "cancelled" }),
 *   },
 *   read: "owner",
 *   create: "member",
 * },
 * timeOff: { columns: { from: datetime(), to: datetime() }, read: "staff" },
 * ```
 */
export const slot = ({
  cancelBefore,
  closed,
  every = 30,
  lasts,
  maxDays = 60,
  open,
  per,
  ...options
}: SlotOptions): Column<string, never> => ({
  ...options,
  from: "now",
  kind: "datetime",
  maxDays,
  slot: {
    ...(cancelBefore === undefined ? {} : { cancelBefore }),
    ...(closed === undefined ? {} : { closed }),
    every,
    lasts,
    open,
    ...(per === undefined ? {} : { per }),
  },
});

/**
 * Somebody with an account: the coach of a team, who a task is for. Chosen by
 * name in the form, and shown with their picture. In `seed` it is their name.
 *
 * Its name then works in every rule, here and in the tables that refer to this
 * one: `update: "assignee"`. And a table with one says who belongs to what its
 * `ref` points at: with `coaches: { columns: { team: ref("teams"), coach: member() } }`,
 * `update: "coaches"` in `matches` is for the coaches of that match's team.
 */
export const member = <const Options extends ColumnOptions>(
  options?: Options,
): Column<Nullable<number, Options>, never, string> => ({
  ...options,
  kind: "member",
});

interface RefOptions extends ColumnOptions {
  /**
   * Members type the value of this `text({ unique: true })` column instead of
   * choosing from a list: a discount code, an invitation. They need not be able
   * to see that table. Left empty when `optional`, and fixed once saved.
   */
  by?: string;
  /**
   * With `max`: an `int` column of this table that says how many places the
   * row takes, like the people of a booking.
   */
  count?: string;
  /**
   * How many rows may point at one parent: a number, or the name of an `int`
   * column of the parent. Counted under a lock, so two members can't both
   * take the last place.
   */
  max?: number | string;
  /**
   * Only for members who have a row of their own for the same parent in this
   * table: `ref("products", { needs: "orders" })` for who ordered it. Rows that
   * were cancelled or rejected don't count.
   */
  needs?: RefNeeds | string;
  /**
   * Each member may add one row per parent, e.g. one vote or one place. With
   * the name of a `ref` column of the parent, one for everything it points at:
   * `ref("entries", { oncePerUser: "contest" })` is one vote per contest.
   */
  oncePerUser?: boolean | string;
  /**
   * `true`: members can only choose rows they added themselves, staff any.
   * `false`: nobody can choose their own, e.g. to rate or vote for it.
   */
  own?: boolean;
  /**
   * Deleting the parent deletes these rows (`cascade`), is refused while there
   * are any (`restrict`) or empties the column (`set null`). An `optional` one
   * is emptied unless set: an order outlives its discount code.
   */
  onDelete?: "cascade" | "restrict" | "set null";
  /**
   * A `date` or `datetime` column of the parent: once it has passed, the parent
   * can't be chosen any more. Empty there means no end.
   */
  until?: string;
  /**
   * Only parents with these values can be chosen, e.g. `{ available: true }`.
   * Rows that refer to one already stay as they are.
   */
  where?: RefWhere;
}

/** Points at a row of another table of this feature. */
export const ref = <
  const Table extends string,
  const Options extends RefOptions,
>(
  table: Table,
  { max, needs, ...options }: Options = {} as Options,
): Column<Nullable<number, Options>, Table> => ({
  onDelete: options.optional === true ? "set null" : "cascade",
  ...options,
  kind: "ref",
  maxRows: max,
  ...(needs === undefined
    ? {}
    : { needs: typeof needs === "string" ? { in: needs } : needs }),
  table,
});

interface CartOptions extends Pick<ColumnOptions, "hint" | "label"> {
  /** How many of one a member may take, 99 unless set. */
  max?: number;
  /** The `number()` column with the price of one. */
  price?: string;
  /**
   * The `int()` column with how many are left. Adding a row takes them, under a
   * lock; cancelling or deleting it puts them back.
   */
  stock?: string;
  /** As in {@link ref}. */
  until?: string;
  /** As in {@link ref}. */
  where?: RefWhere;
}

/**
 * Several rows of another table with a quantity each: the lines of an order.
 * Members put rows in a cart from the other table's cards, and check out with
 * the form of this one. Names and prices are read on the server and kept as
 * they were, so an order does not change with the shop.
 *
 * @example
 * ```ts
 * orders: {
 *   columns: {
 *     items: cart("products", { price: "price", stock: "stock" }),
 *     address: text({ multiline: true }),
 *     status: steps(["new", "sent"], { cancel: "cancelled" }),
 *   },
 *   create: "member",
 *   read: "owner",
 * }
 * ```
 */
export const cart = (
  table: string,
  { max = 99, ...options }: CartOptions = {},
): Column<CartLine[], never, readonly Pick<CartLine, "id" | "quantity">[]> => ({
  ...options,
  kind: "cart",
  max,
  of: table,
});

/** `pickupDate`, `pickup_date` → `Pickup date`. */
export const humanize = (key: string): string => {
  const words = key
    .replaceAll(/([a-z\d])([A-Z])/g, "$1 $2")
    .replaceAll(/[_-]+/g, " ")
    .trim()
    .toLowerCase();

  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};
