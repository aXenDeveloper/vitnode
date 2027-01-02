import type { ColumnSpec } from "@/features/columns";
import type { ResolvedFeatureTable } from "@/features/define";

import { isCreateField } from "@/features/define";
import {
  addDays,
  columnSchema,
  daysAhead,
  isClosed,
  todayIn,
} from "@/features/schema";

const DAY = 86_400_000;
/** Places a parent offers when its own column says how many. */
const PLACES = 2;

const clamp = (value: number, { max, min }: ColumnSpec): number =>
  Math.min(Math.max(value, min ?? value), max ?? Number.MAX_SAFE_INTEGER);

const sentence = (round: number, { max = 200, min = 0 }: ColumnSpec) => {
  const number = String(round);
  const text = `Test ${number} by vitnode check`.padEnd(min, ".");

  return text.length <= max
    ? text
    : `${"test".slice(0, Math.max(0, max - number.length))}${number}`.slice(
        -max,
      );
};

/** Further than this no day is tried, when a column closes most of them. */
const MAX_DAYS_AHEAD = 120;

/** A day the column accepts, from tomorrow on; the next one for every `round`. */
const openDay = (column: ColumnSpec, round: number, today: string): string => {
  const first = Math.max(1, daysAhead(column.from ?? 0));
  const last = Math.max(first, column.maxDays ?? MAX_DAYS_AHEAD);
  const days = Array.from({ length: last - first + 1 }, (_, index) =>
    addDays(today, first + index),
  ).filter(day => !isClosed(column, day));

  return days[round % days.length] ?? addDays(today, first);
};

/** A value the column accepts; another one for every `round`. */
export const columnValue = (
  column: ColumnSpec,
  { round, timeZone }: { round: number; timeZone: string },
): unknown => {
  const { kind, maxDays, options = [] } = column;
  const days = 1 + round;
  const ahead = maxDays === undefined ? days : Math.min(days, maxDays);

  switch (kind) {
    // Its products have to be there first, see `prepare`.
    case "cart":
      return null;
    case "choice":
      return options[round % options.length];
    case "date":
      return openDay(column, round, todayIn(timeZone));
    case "datetime":
      return new Date(Date.now() + ahead * DAY - 60_000).toISOString();
    case "flag":
      return round % 2 === 1;
    // The number of a file somebody uploaded, which nobody can make up.
    case "image":
      return null;
    // Somebody with an account, see `prepare`.
    case "member":
      return null;
    case "int":
    case "number":
    case "rating":
      return clamp((column.min ?? 1) + round, column);
    case "ref":
      return null;
    case "text":
      return sentence(round, column);
  }
};

const HOUR = DAY / 24;

/** Nights of a made-up booking. */
const STAY = 2;

/** The two ends of a booking, in order, each `round` after the one before. */
const stayOf = (
  { columns, noOverlap }: Pick<ResolvedFeatureTable, "columns" | "noOverlap">,
  { round, timeZone }: { round: number; timeZone: string },
): Record<string, unknown> => {
  if (!noOverlap) return {};
  const [from, to] = [columns[noOverlap.from], columns[noOverlap.to]];
  if (from.kind === "datetime") {
    const start = Date.now() + (1 + round) * DAY;

    return {
      [noOverlap.from]: new Date(start).toISOString(),
      [noOverlap.to]: new Date(start + DAY / 24).toISOString(),
    };
  }
  const today = todayIn(timeZone);
  const limit = Math.min(
    from.maxDays ?? MAX_DAYS_AHEAD,
    (to.maxDays ?? MAX_DAYS_AHEAD) - STAY,
  );
  const first = Math.max(
    1,
    daysAhead(from.from ?? 0),
    daysAhead(to.from ?? 0) - STAY,
  );
  const days = Array.from({ length: Math.max(1, limit - first + 1) }, (_, at) =>
    addDays(today, first + at),
  ).filter(day => !isClosed(from, day) && !isClosed(to, addDays(day, STAY)));
  const start =
    days[(round * (STAY + 1)) % Math.max(1, days.length)] ??
    addDays(today, first);

  return { [noOverlap.from]: start, [noOverlap.to]: addDays(start, STAY) };
};

const isValid = (key: string, column: ColumnSpec, value: unknown): boolean =>
  columnSchema(key, column, "").safeParse(value).success;

/**
 * What a form for this table could send, without its references and pictures.
 * The first seeded row comes first: its author chose values that make sense
 * together.
 */
export const rowValues = (
  table: ResolvedFeatureTable,
  {
    placeColumns = [],
    round,
    timeZone,
    wanted = {},
  }: {
    /** Columns that say how many rows may refer to the row. */
    placeColumns?: readonly string[];
    round: number;
    timeZone: string;
    /** What the row has to have for another one to refer to it. */
    wanted?: Readonly<Record<string, unknown>>;
  },
): Record<string, unknown> => {
  const seed = (table.seed[0] ?? {}) as Record<string, unknown>;
  const stay = { ...stayOf(table, { round, timeZone }), ...wanted };

  return Object.fromEntries(
    Object.entries(table.columns).flatMap(([key, column]) => {
      if (
        ["cart", "member", "ref"].includes(column.kind) ||
        !isCreateField(table, key, column)
      ) {
        return [];
      }
      if (key in stay) return [[key, stay[key]]];
      if (column.kind === "image") return [];
      if (placeColumns.includes(key)) return [[key, clamp(PLACES, column)]];
      const distinct = column.unique === true || table.unique.includes(key);
      const seeded = seed[key];
      if (
        !distinct &&
        seeded !== undefined &&
        !["date", "datetime"].includes(column.kind) &&
        isValid(key, column, seeded)
      ) {
        return [[key, seeded]];
      }
      // A default is the state a new row starts in, such as "open". One that
      // the form would refuse, such as no text, has to be filled in.
      const hasDefault =
        column.default !== undefined && isValid(key, column, column.default);
      if ((column.optional || hasDefault) && !distinct) return [];

      // What ends comes after what starts, as in "from" and "to".
      const earlier = Object.keys(table.columns)
        .slice(0, Object.keys(table.columns).indexOf(key))
        .filter(other => table.columns[other].kind === column.kind).length;
      if (column.kind === "date") {
        return [
          [key, columnValue(column, { round: round + earlier, timeZone })],
        ];
      }
      const value = columnValue(column, { round, timeZone });

      return [
        [
          key,
          column.kind === "datetime" && earlier > 0
            ? new Date(Date.parse(String(value)) + earlier * HOUR).toISOString()
            : value,
        ],
      ];
    }),
  );
};

/** Another value for a column than `current`, or `undefined` when there is none. */
export const otherValue = (
  column: ColumnSpec,
  current: unknown,
  timeZone: string,
): unknown =>
  Array.from({ length: 4 }, (_, round) =>
    columnValue(column, { round, timeZone }),
  ).find(value => value !== null && value !== current);

/** The tables of a feature, each after those it refers to. */
export const inOrder = (
  tables: ReadonlyMap<string, ResolvedFeatureTable>,
): ResolvedFeatureTable[] => {
  const ordered = new Set<ResolvedFeatureTable>();
  const add = (table: ResolvedFeatureTable, path: readonly string[]) => {
    for (const { of, table: target } of Object.values(table.columns)) {
      const parent = tables.get(target ?? of ?? "");
      if (parent && !path.includes(parent.name)) {
        add(parent, [...path, parent.name]);
      }
    }
    ordered.add(table);
  };
  for (const table of tables.values()) add(table, [table.name]);

  return [...ordered];
};
