import type { SQL } from "drizzle-orm";

import {
  and,
  asc,
  eq,
  getTableName,
  gt,
  inArray,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { CartLine, ColumnSpec } from "./columns";
import type { FeatureScope } from "./context";
import type { AnyFeatureRow } from "./define";

import { humanize } from "./columns";
import {
  FeatureError,
  hasEnded,
  isAvailable,
  mayBeAmong,
  signedIn,
  tableOf,
  toFeatureRow,
  UNAVAILABLE,
  visibleRows,
} from "./context";
import {
  cartLineName,
  cartOf,
  columnLabel,
  isCalledOff,
  referencesOf,
} from "./define";
import { personColumnOf } from "./people";
import { roundedFor, columnSchema } from "./schema";
import { liveRows } from "./tables";

type Values = Record<string, unknown>;

/** What a member reads who lacks the row that `ref(…, { needs })` asks for. */
export const needsMessage = (table: string): string =>
  `Only for members who have this in their ${humanize(table).toLowerCase()}.`;

/**
 * Which of `ids` the viewer has in the table that `needs` names: what they
 * ordered, or the classes they booked.
 */
export const ownedAmong = async (
  scope: FeatureScope,
  { needs, table: target }: Pick<ColumnSpec, "needs" | "table">,
  ids: readonly number[],
): Promise<ReadonlySet<number>> => {
  if (!needs || !scope.viewer || ids.length === 0) return new Set();
  const { pg, table } = tableOf(scope, needs.in);
  const mine = and(
    eq(pg[personColumnOf(table) ?? "userId"], scope.viewer.id),
    liveRows(table, pg),
    ...Object.entries(needs.where ?? {}).map(([key, value]) =>
      eq(pg[key], value),
    ),
  );
  const found = new Set<number>();
  const cart = cartOf(table);
  if (cart && cart.of === target) {
    const lines = sql`jsonb_array_elements(${pg[cart.key]}) as "line"`;
    const id = sql<number>`("line"->>'id')::int`;
    const rows = await scope.db
      .selectDistinct({ id })
      .from(pg)
      .crossJoin(lines)
      .where(and(mine, inArray(id, [...ids])));
    for (const row of rows) found.add(row.id);
  }
  const reference = referencesOf(table).find(entry => entry.table === target);
  if (reference) {
    const column = pg[reference.key];
    const rows = await scope.db
      .selectDistinct({ id: column })
      .from(pg)
      .where(and(mine, inArray(column, [...ids])));
    for (const row of rows) found.add(Number(row.id));
  }

  return found;
};

/**
 * Replaces what members typed for `ref(…, { by })` columns, like a discount
 * code, with the id of the row it names. Capitals don't matter.
 *
 * @throws A 404 that names the field. It does not say whether the table can be
 * seen, only that nothing has this value.
 */
export const resolveTyped = async (
  scope: FeatureScope,
  name: string,
  values: Values,
): Promise<Values> => {
  const { table } = tableOf(scope, name);
  const resolved = { ...values };
  for (const { column, key, table: target } of referencesOf(table)) {
    const typed = values[key];
    if (column.by === undefined || typeof typed !== "string") continue;
    const { pg } = tableOf(scope, target);
    // One connection: a transaction runs its queries one by one anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const found = await scope.db
      .select({ id: pg.id, value: pg[column.by] })
      .from(pg)
      .where(sql`lower(${pg[column.by]}) = lower(${typed})`)
      .orderBy(asc(pg.id))
      .limit(2);
    const row = found.find(({ value }) => value === typed) ?? found.at(0);
    if (!row) {
      throw new FeatureError(
        404,
        `${columnLabel(key, column)}: this one isn’t valid.`,
        key,
      );
    }
    resolved[key] = row.id;
  }

  return resolved;
};

/** Takes `lines` from the stock, or with `-1` puts them back. */
const moveStock = async (
  scope: FeatureScope,
  name: string,
  lines: readonly CartLine[],
  direction: -1 | 1,
): Promise<void> => {
  const cart = cartOf(tableOf(scope, name).table);
  const stock = cart?.column.stock;
  if (!cart || stock === undefined) return;
  const { pg } = tableOf(scope, cart.of);
  // Everybody in the same order, so that two carts can't wait for each other.
  for (const { id, quantity } of lines.toSorted((a, b) => a.id - b.id)) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await scope.db
      .update(pg)
      .set({ [stock]: sql`${pg[stock]} - ${quantity * direction}` })
      .where(eq(pg.id, id));
  }
};

const linesOf = (value: unknown): CartLine[] =>
  Array.isArray(value) ? (value as CartLine[]) : [];

/**
 * The lines of a cart with the names and prices of now. With `take`, the rows
 * are locked until the transaction ends and what was ordered leaves the stock.
 *
 * @throws A 409 that names what is gone, or how many are left.
 */
export const claimCart = async (
  scope: FeatureScope,
  name: string,
  value: unknown,
  { take }: { take: boolean },
): Promise<CartLine[]> => {
  const cart = cartOf(tableOf(scope, name).table);
  if (!cart) return [];
  const { column, key } = cart;
  const { pg, table } = tableOf(scope, cart.of);
  const wanted = linesOf(value);
  const query = scope.db
    .select()
    .from(pg)
    .where(
      and(
        inArray(
          pg.id,
          wanted.map(({ id }) => id),
        ),
        visibleRows(scope, cart.of, pg),
      ),
    )
    .orderBy(asc(pg.id));
  const rows = new Map(
    (await (take ? query.for("update") : query)).map(found => {
      const row = toFeatureRow(found);

      return [row.id, row];
    }),
  );
  const lines = wanted.map(({ id, quantity }): CartLine => {
    const row = rows.get(id);
    if (!row) {
      throw new FeatureError(
        409,
        `${columnLabel(key, column)}: something in it is no longer available. Take it out.`,
        key,
      );
    }
    const title = cartLineName(table, row);
    if (!isAvailable(column, row) || hasEnded(scope, column, row)) {
      throw new FeatureError(
        409,
        `“${title}” isn’t available right now. Take it out.`,
        key,
      );
    }
    const left = column.stock === undefined ? null : row[column.stock];
    if (typeof left === "number" && left < quantity) {
      throw new FeatureError(
        409,
        left <= 0
          ? `“${title}” is sold out. Take it out.`
          : `Only ${String(left)} left of “${title}”.`,
        key,
      );
    }

    return {
      id,
      name: title,
      price: column.price === undefined ? null : Number(row[column.price] ?? 0),
      quantity,
    };
  });
  if (take) await moveStock(scope, name, lines, 1);

  return lines;
};

/**
 * Keeps what rows take in step with their state: a cancelled order puts its
 * products back, and one that is taken up again needs them to be there.
 */
export const moveClaims = async (
  scope: FeatureScope,
  name: string,
  before: AnyFeatureRow,
  after: AnyFeatureRow | null,
): Promise<void> => {
  const { table } = tableOf(scope, name);
  const cart = cartOf(table);
  const wasLive = !isCalledOff(table, before);
  if (after === null) {
    // What was sent out is not on the shelf again when its order is deleted.
    const isUntouched = table.steps.every(
      ({ key }) => before[key] === table.columns[key].steps?.[0],
    );
    if (cart && wasLive && isUntouched) {
      await moveStock(scope, name, linesOf(before[cart.key]), -1);
    }

    return;
  }
  const isLive = !isCalledOff(table, after);
  if (wasLive === isLive) return;
  if (wasLive) {
    if (cart) await moveStock(scope, name, linesOf(before[cart.key]), -1);

    return;
  }
  if (cart) {
    await claimCart(scope, name, before[cart.key], { take: true });
  }
  await claimTime(scope, name, after, before.id);
  for (const { column, key, table: target } of referencesOf(table)) {
    const parent = after[key] as AnyFeatureRow | null;
    if (column.maxRows === undefined || !parent) continue;
    const { pg } = tableOf(scope, target);
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await scope.db
      .select({ id: pg.id })
      .from(pg)
      .where(eq(pg.id, parent.id))
      .for("update");
    await claimPlaces(scope, name, {
      exceptId: before.id,
      key,
      parent,
      values: after,
    });
  }
};

/** What `max` means for this parent: a number, or what its column says. */
export const maxRowsOf = (
  maxRows: number | string | undefined,
  parent: AnyFeatureRow,
): null | number => {
  const max = typeof maxRows === "string" ? parent[maxRows] : maxRows;

  return typeof max === "number" ? max : null;
};

/** How many places rows take together: one each, or what `count` says. */
export const placesTaken = (
  scope: FeatureScope,
  name: string,
  { count }: Pick<ColumnSpec, "count">,
): SQL<number> => {
  const { pg } = tableOf(scope, name);

  return count === undefined
    ? sql<number>`count(*)`.mapWith(Number)
    : sql<number>`coalesce(sum(${pg[count]}), 0)`.mapWith(Number);
};

/**
 * Refuses a row for which a parent has no place left. The parent is locked, so
 * the count can't change until the transaction ends.
 */
export const claimPlaces = async (
  scope: FeatureScope,
  name: string,
  {
    exceptId,
    key,
    parent,
    values,
  }: {
    exceptId: number | undefined;
    key: string;
    parent: AnyFeatureRow;
    values: Values;
  },
): Promise<void> => {
  const { pg, table } = tableOf(scope, name);
  const column = table.columns[key];
  const max = maxRowsOf(column.maxRows, parent);
  if (max === null) return;
  const [{ taken }] = await scope.db
    .select({ taken: placesTaken(scope, name, column) })
    .from(pg)
    .where(
      and(
        eq(pg[key], parent.id),
        liveRows(table, pg),
        exceptId === undefined ? undefined : ne(pg.id, exceptId),
      ),
    );
  const wanted = column.count === undefined ? 1 : Number(values[column.count]);
  const left = Math.max(0, max - taken);
  if (wanted <= left) return;
  throw new FeatureError(
    409,
    left === 0
      ? "It’s already full."
      : `Only ${String(left)} ${left === 1 ? "place" : "places"} left.`,
    left === 0 ? key : column.count,
  );
};

/** Refuses a row whose time overlaps another one's, see `noOverlap`. */
export const claimTime = async (
  scope: FeatureScope,
  name: string,
  row: Readonly<Record<string, unknown>>,
  exceptId?: number,
): Promise<void> => {
  const { pg, table } = tableOf(scope, name);
  if (!table.noOverlap || isCalledOff(table, row)) return;
  const { from, per, to } = table.noOverlap;
  const isDay = table.columns[from].kind === "date";
  const moment = (key: string) =>
    isDay ? String(row[key]) : new Date(row[key] as Date | string);
  const [start, end] = [moment(from), moment(to)];
  if (isDay ? end < start : end <= start) {
    throw new FeatureError(
      400,
      `${columnLabel(to, table.columns[to])} must be after ${columnLabel(from, table.columns[from]).toLowerCase()}.`,
      to,
    );
  }
  const parent = per === undefined ? null : row[per];
  const shared = Number(
    typeof parent === "object" ? (parent as AnyFeatureRow | null)?.id : parent,
  );
  // Nothing was chosen, so there is nothing to be taken.
  if (per !== undefined && !Number.isInteger(shared)) return;
  // Everybody who books the same one waits here until this is saved.
  await scope.db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`${getTableName(pg)}.time:${String(per === undefined ? "" : shared)}`}))`,
  );
  const [taken] = await scope.db
    .select({ id: pg.id })
    .from(pg)
    .where(
      and(
        per === undefined ? undefined : eq(pg[per], shared),
        liveRows(table, pg),
        exceptId === undefined ? undefined : ne(pg.id, exceptId),
        or(and(lt(pg[from], end), gt(pg[to], start)), eq(pg[from], start)),
      ),
    )
    .limit(1);
  if (taken) {
    throw new FeatureError(
      409,
      "This time is already taken. Pick another.",
      from,
    );
  }
};

/** A row that notes which of its columns somebody looks at. */
const noting = (row: AnyFeatureRow, read: Set<string>): AnyFeatureRow =>
  new Proxy(row, {
    get: (target, key) => {
      if (typeof key === "string") read.add(key);

      return target[key as string];
    },
  });

/**
 * What the table's `compute` says for a row as it would be saved, its
 * references loaded. Each one sees those before it. With `changed`, the columns
 * an edit changes, what was worked out from other columns stays as it is: a new
 * address doesn't bring an old order to the prices of today.
 *
 * @throws A 400 when a column can't hold what comes out.
 */
export const computedValues = (
  scope: FeatureScope,
  name: string,
  row: AnyFeatureRow,
  { changed }: { changed?: readonly string[] } = {},
): Values => {
  const { table } = tableOf(scope, name);
  const { viewer } = scope;
  const values: Values = {};
  for (const [key, work] of Object.entries(table.compute)) {
    const column = table.columns[key];
    const read = new Set<string>();
    const worked = work({
      row: noting({ ...row, ...values }, read),
      staff: viewer?.staff === true,
      today: scope.today,
      user: { id: viewer?.id ?? 0, name: viewer?.name ?? "" },
    });
    const isKept =
      changed !== undefined &&
      read.size > 0 &&
      ![...read].some(column => changed.includes(column) || column in values);
    if (isKept) continue;
    const value = roundedFor(column, worked);
    // Dates are checked for what they are, not for when they are.
    const { closed: _, from: __, maxDays: ___, ...timeless } = column;
    const parsed = columnSchema(key, timeless, scope.today).safeParse(value);
    if (!parsed.success) {
      throw new FeatureError(
        400,
        parsed.error.issues[0]?.message ??
          `${columnLabel(key, column)} is wrong.`,
      );
    }
    values[key] = parsed.data ?? null;
  }

  return values;
};

/** What the server would save for a form that is being filled in. */
export interface FeaturePreview {
  /** The cart with the prices of now. */
  lines: CartLine[];
  /** What is wrong with what was typed so far, by column. */
  problems: Record<string, string>;
  /** What `compute` works out. */
  values: Values;
}

/**
 * Works out what a row would cost without adding it. What is missing so far is
 * left out; only codes and the cart can be wrong already.
 */
export const previewFeatureRow = async (
  scope: FeatureScope,
  name: string,
  input: Values,
): Promise<FeaturePreview> => {
  const { table } = tableOf(scope, name);
  if (!table.guests) signedIn(scope);
  if (
    table.create.by === "staff" &&
    !scope.viewer?.staff &&
    !mayBeAmong(scope, table.create)
  ) {
    throw new FeatureError(403, "You can’t do this.");
  }
  const problems: Record<string, string> = {};
  const row: Record<string, unknown> = {};
  let lines: CartLine[] = [];
  const blame = (key: string, error: unknown) => {
    if (!(error instanceof FeatureError)) throw error;
    problems[key] = error.message;
  };
  for (const [key, column] of Object.entries(table.columns)) {
    row[key] = column.default ?? null;
    const parsed = columnSchema(key, column, scope.today).safeParse(input[key]);
    if (!(key in input) || !parsed.success || parsed.data === null) continue;
    row[key] = parsed.data;
    if (column.kind === "cart") {
      try {
        // One connection, and few columns that need one.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        lines = await claimCart(scope, name, parsed.data, { take: false });
        row[key] = lines;
      } catch (error) {
        row[key] = [];
        blame(key, error);
      }
    }
    if (column.kind !== "ref") continue;
    row[key] = null;
    try {
      const { [key]: id } = await resolveTyped(scope, name, {
        [key]: parsed.data,
      });
      const { pg } = tableOf(scope, column.table ?? "");
      const [found] = await scope.db
        .select()
        .from(pg)
        .where(
          and(
            eq(pg.id, id as number),
            column.by === undefined
              ? visibleRows(scope, column.table ?? "", pg)
              : undefined,
          ),
        );
      if (!found) continue;
      const parent = toFeatureRow(found);
      if (!isAvailable(column, parent) || hasEnded(scope, column, parent)) {
        throw new FeatureError(
          409,
          unavailableMessage(scope, key, column, parent),
        );
      }
      row[key] = parent;
    } catch (error) {
      blame(key, error);
    }
  }
  let values: Values = {};
  try {
    values = computedValues(scope, name, row as AnyFeatureRow);
  } catch {
    // It needs what is not filled in yet.
  }

  return { lines, problems, values };
};

/** Why a parent can't be chosen: it is over, or not offered right now. */
export const unavailableMessage = (
  scope: FeatureScope,
  key: string,
  column: ColumnSpec,
  parent: AnyFeatureRow,
): string =>
  hasEnded(scope, column, parent)
    ? column.by === undefined
      ? "This is over, so it can’t be chosen any more."
      : `${columnLabel(key, column)}: this one has expired.`
    : UNAVAILABLE;
