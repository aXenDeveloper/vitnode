import {
  and,
  eq,
  getTableName,
  gt,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { FeatureScope } from "./context";
import type { AnyFeatureRow } from "./define";
import type { Span } from "./slots";

import { FeatureError, tableOf } from "./context";
import { isCalledOff, referencesOf } from "./define";
import { addDays } from "./schema";
import { closedColumns, lengthFrom, slotOf, timesLeft } from "./slots";
import { liveRows } from "./tables";
import { momentAt } from "./times";

const DAY = 86_400_000;
const MINUTE = 60_000;

/** The id a reference holds, whether its row is loaded or not. */
const idIn = (value: unknown): null | number => {
  const id = Number(
    typeof value === "object" && value !== null
      ? (value as AnyFeatureRow).id
      : (value ?? undefined),
  );

  return Number.isInteger(id) ? id : null;
};

const spanOf = (start: unknown, end: unknown): Span => ({
  end: new Date(end as Date).getTime(),
  start: new Date(start as Date).getTime(),
});

/** How long a booking with these values takes, in minutes. */
const minutesOf = async (
  scope: FeatureScope,
  name: string,
  values: Readonly<Record<string, unknown>>,
): Promise<number> => {
  const { table } = tableOf(scope, name);
  const slot = slotOf(table);
  const from = lengthFrom(slot?.rule.lasts ?? 0);
  if (!from) return Number(slot?.rule.lasts);
  if (from.ref === undefined) return Number(values[from.column]);
  const reference = referencesOf(table).find(({ key }) => key === from.ref);
  const id = idIn(values[from.ref]);
  if (!reference || id === null) {
    throw new FeatureError(400, "Choose what it is for first.", from.ref);
  }
  const { pg } = tableOf(scope, reference.table);
  const [parent] = await scope.db
    .select({ minutes: pg[from.column] })
    .from(pg)
    .where(eq(pg.id, id));
  if (!parent) {
    throw new FeatureError(404, "This no longer exists. Refresh the page.");
  }

  return Number(parent.minutes);
};

/** What nobody can book any more: other bookings, and the times taken out. */
const busyTimes = async (
  scope: FeatureScope,
  name: string,
  values: Readonly<Record<string, unknown>>,
  exceptId?: number,
): Promise<Span[]> => {
  const { pg, table } = tableOf(scope, name);
  const slot = slotOf(table);
  if (!slot) return [];
  const { key, rule } = slot;
  const from = lengthFrom(rule.lasts);
  const reference = referencesOf(table).find(entry => entry.key === from?.ref);
  const per = rule.per === undefined ? null : idIn(values[rule.per]);
  const booked = await scope.db
    .select({
      length: reference
        ? pg[reference.key]
        : from
          ? pg[from.column]
          : sql<number>`${Number(rule.lasts)}`,
      start: pg[key],
    })
    .from(pg)
    .where(
      and(
        gt(pg[key], new Date(Date.now() - DAY)),
        rule.per === undefined || per === null
          ? undefined
          : eq(pg[rule.per], per),
        liveRows(table, pg),
        exceptId === undefined ? undefined : ne(pg.id, exceptId),
      ),
    );
  const lengths = new Map<unknown, number>();
  if (reference && from && booked.length > 0) {
    const { pg: parents } = tableOf(scope, reference.table);
    const rows = await scope.db
      .select({ id: parents.id, minutes: parents[from.column] })
      .from(parents)
      .where(inArray(parents.id, [...new Set(booked.map(row => row.length))]));
    for (const { id, minutes } of rows) lengths.set(id, Number(minutes));
  }
  const spans = booked.map(({ length, start }) => {
    const begins = new Date(start as Date).getTime();
    const minutes = reference ? (lengths.get(length) ?? 0) : Number(length);

    return { end: begins + minutes * MINUTE, start: begins };
  });
  if (rule.closed === undefined) return spans;

  const off = tableOf(scope, rule.closed);
  const columns = closedColumns(off.table);
  if (!columns) return spans;
  // Time off of one stylist is not everybody's; without one, it is.
  const target = rule.per === undefined ? null : table.columns[rule.per].table;
  const whose = referencesOf(off.table).find(entry => entry.table === target);
  const column = (key: string) => off.pg[key];
  const isTheirs =
    whose && per !== null
      ? or(eq(column(whose.key), per), isNull(column(whose.key)))
      : undefined;
  const closed = await scope.db
    .select()
    .from(off.pg)
    .where(
      and(
        "day" in columns
          ? gt(column(columns.day), addDays(scope.today, -1))
          : gt(column(columns.to), new Date()),
        liveRows(off.table, off.pg),
        isTheirs,
      ),
    );

  return [
    ...spans,
    ...closed.map((row: Record<string, unknown>) => {
      if ("from" in columns) return spanOf(row[columns.from], row[columns.to]);
      const day = String(row[columns.day]);

      return {
        end: momentAt(addDays(day, 1), "00:00", scope.timeZone),
        start: momentAt(day, "00:00", scope.timeZone),
      };
    }),
  ];
};

/**
 * The free times of a table with a `slot()`, by day. It says nothing about who
 * has the others.
 */
export const freeTimes = async (
  scope: FeatureScope,
  name: string,
  values: Readonly<Record<string, unknown>>,
  exceptId?: number,
): Promise<Record<string, string[]>> => {
  const slot = slotOf(tableOf(scope, name).table);
  if (!slot) return {};
  const { per } = slot.rule;
  if (per !== undefined && idIn(values[per]) === null) {
    throw new FeatureError(400, "Choose who or what it is with first.", per);
  }

  return timesLeft(slot, {
    busy: await busyTimes(scope, name, values, exceptId),
    minutes: await minutesOf(scope, name, values),
    timeZone: scope.timeZone,
  });
};

/** Refuses a time that is not free, held until the row is saved. */
export const claimSlot = async (
  scope: FeatureScope,
  name: string,
  row: Readonly<Record<string, unknown>>,
  exceptId?: number,
): Promise<void> => {
  const { pg, table } = tableOf(scope, name);
  const slot = slotOf(table);
  if (!slot || isCalledOff(table, row)) return;
  const { key, rule } = slot;
  const shared = rule.per === undefined ? null : idIn(row[rule.per]);
  // Everybody who books waits here until this one is saved.
  await scope.db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`${getTableName(pg)}.slot:${String(shared ?? "")}`}))`,
  );
  const wanted = new Date(row[key] as Date | string).getTime();
  const free = await freeTimes(scope, name, row, exceptId);
  const isFree = Object.values(free).some(times =>
    times.some(time => Date.parse(time) === wanted),
  );
  if (!isFree) {
    throw new FeatureError(409, "This time isn’t free. Pick another.", key);
  }
};
