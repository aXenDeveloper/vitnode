import type { ColumnSpec, SlotRule, TimeBefore, Weekday } from "./columns";
import type {
  AnyFeatureRow,
  FeatureGuard,
  ResolvedFeatureTable,
} from "./define";

import { humanize, WEEKDAYS } from "./columns";
import { addDays, todayIn } from "./schema";
import { momentAt } from "./times";

const MINUTE = 60_000;
const HOURS = /^([01]\d|2[0-3]):[0-5]\d-(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;
const BEFORE = /^(\d+) (day|hour)s?$/;
/** As far ahead as the times are worked out at once. */
export const MAX_SLOT_DAYS = 180;

/** The table's `slot()` column, if it has one. */
export const slotOf = ({
  columns,
}: Pick<ResolvedFeatureTable, "columns">):
  | undefined
  | { key: string; maxDays: number; rule: SlotRule } =>
  Object.entries(columns).flatMap(([key, { maxDays = 60, slot }]) =>
    slot ? [{ key, maxDays, rule: slot }] : [],
  )[0];

/** `Tue-Fri` as its days; `undefined` for what is no weekday. */
const daysOf = (days: string): readonly Weekday[] | undefined => {
  const [first, last = first, ...rest] = days
    .split("-")
    .map(name => WEEKDAYS.findIndex(day => day === name));
  if (first < 0 || last < 0 || rest.length > 0) return undefined;
  const count = ((last - first + WEEKDAYS.length) % WEEKDAYS.length) + 1;

  return Array.from(
    { length: count },
    (_, index) => WEEKDAYS[(first + index) % WEEKDAYS.length],
  );
};

/** When a day is open, as `["09:00", "18:00"]` each. */
const openOn = ({ open }: SlotRule, day: string): [string, string][] => {
  const weekday = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];

  return Object.entries(open)
    .filter(([days]) => daysOf(days)?.includes(weekday))
    .flatMap(([, hours]) => hours ?? [])
    .map(hours => hours.split("-") as [string, string]);
};

/** How long `"2 days"` is, in milliseconds. */
export const durationOf = (before: string): number => {
  const [, amount = "0", unit] = BEFORE.exec(before) ?? [];

  return Number(amount) * (unit === "day" ? 24 : 1) * 60 * MINUTE;
};

/** The `ref` and the column of what it points at, for `"service.minutes"`. */
export const lengthFrom = (
  lasts: SlotRule["lasts"],
): undefined | { column: string; ref?: string } => {
  if (typeof lasts === "number") return undefined;
  const [first, second] = lasts.split(".");

  return second === undefined
    ? { column: first }
    : { column: second, ref: first };
};

/** The columns that say from when to when a row of `closed` is, or its day. */
export const closedColumns = ({
  columns,
}: Pick<ResolvedFeatureTable, "columns">):
  | undefined
  | { day: string }
  | { from: string; to: string } => {
  const named = (kind: ColumnSpec["kind"]) =>
    Object.keys(columns).filter(key => columns[key].kind === kind);
  const [from, to] = named("datetime");
  if (to !== undefined) return { from, to };
  const [day] = named("date");

  return day === undefined ? undefined : { day };
};

/** What is wrong with a `slot()`, in words that say how to put it right. */
export const slotProblem = (
  column: ColumnSpec,
  columns: Readonly<Record<string, ColumnSpec>>,
  tables: Readonly<Record<string, { columns: Record<string, ColumnSpec> }>>,
): string | undefined => {
  const { maxDays = 0, slot } = column;
  if (!slot) return undefined;
  const { cancelBefore, closed, every = 30, lasts, open, per } = slot;
  const days = Object.keys(open ?? {});
  if (days.length === 0) {
    return `.open says when it is open: open: { "Mon-Fri": "09:00-17:00" }.`;
  }
  for (const key of days) {
    if (!daysOf(key)) {
      return `.open names "${key}". Use ${WEEKDAYS.join(", ")} or a range like "Mon-Fri".`;
    }
    for (const hours of [open[key as Weekday] ?? []].flat()) {
      const [from, to] = hours.split("-");
      if (!HOURS.test(hours) || from >= to) {
        return `.open["${key}"] is ${JSON.stringify(hours)}. Write it like "09:00-17:00".`;
      }
    }
  }
  if (!Number.isInteger(every) || every < 5 || every > 24 * 60) {
    return ".every is a number of minutes, at least 5.";
  }
  if (!Number.isInteger(maxDays) || maxDays < 1 || maxDays > MAX_SLOT_DAYS) {
    return `.maxDays is a number of days up to ${String(MAX_SLOT_DAYS)}.`;
  }
  const from = lengthFrom(lasts);
  if (!from) {
    if (!Number.isInteger(lasts) || Number(lasts) < 1) {
      return ".lasts is a number of minutes.";
    }
  } else {
    const parent = from.ref === undefined ? undefined : columns[from.ref];
    const holder =
      from.ref === undefined
        ? columns
        : parent?.kind === "ref" && !parent.optional
          ? tables[parent.table ?? ""]?.columns
          : undefined;
    const length = holder?.[from.column];
    if (length?.kind !== "int" || length.optional) {
      return `.lasts is "${String(lasts)}". Use a number of minutes, a required int() column of this table, or one of what a required ref() points at, like "service.minutes".`;
    }
  }
  if (per !== undefined && columns[per]?.kind !== "ref") {
    return `.per: "${per}" must name a ref() column, like the stylist.`;
  }
  if (closed !== undefined) {
    const table = tables[closed];
    if (!table || !closedColumns(table)) {
      return `.closed: "${closed}" must name a table with a date(), or with two datetime() columns, from and to.`;
    }
  }
  if (cancelBefore !== undefined && !BEFORE.test(cancelBefore)) {
    return `.cancelBefore is ${JSON.stringify(cancelBefore)}. Write it like "2 days" or "12 hours".`;
  }

  return undefined;
};

/** A stretch of time, in milliseconds. */
export interface Span {
  end: number;
  start: number;
}

/** The times nobody has yet, by day; days without any are left out. */
export const timesLeft = (
  {
    maxDays,
    rule,
  }: Pick<NonNullable<ReturnType<typeof slotOf>>, "maxDays" | "rule">,
  {
    busy,
    minutes,
    now = Date.now(),
    timeZone,
  }: {
    busy: readonly Span[];
    minutes: number;
    now?: number;
    timeZone: string;
  },
): Record<string, string[]> => {
  const first = todayIn(timeZone, new Date(now));
  const length = minutes * MINUTE;
  const step = (rule.every ?? 30) * MINUTE;
  const isFree = (start: number) =>
    start > now &&
    busy.every(taken => start + length <= taken.start || start >= taken.end);

  return Object.fromEntries(
    Array.from({ length: maxDays }, (_, index) => addDays(first, index))
      .map((day): [string, string[]] => {
        const times = openOn(rule, day).flatMap(([from, to]) => {
          const opens = momentAt(day, from, timeZone);
          const closes =
            to === "24:00"
              ? momentAt(addDays(day, 1), "00:00", timeZone)
              : momentAt(day, to, timeZone);
          const count = Math.floor((closes - opens - length) / step) + 1;

          return Array.from(
            { length: Math.max(0, count) },
            (__, at) => opens + at * step,
          );
        });

        return [
          day,
          [...new Set(times)]
            .filter(isFree)
            .sort((a, b) => a - b)
            .map(time => new Date(time).toISOString()),
        ];
      })
      .filter(([, times]) => times.length > 0),
  );
};

/** `"2 days"` inside a sentence, `"1 day"` for one. */
const inWords = (before: TimeBefore): string => {
  const [, amount, unit] = BEFORE.exec(before) ?? [];

  return `${amount} ${unit}${amount === "1" ? "" : "s"}`;
};

/** Refuses a member, never staff, once it is too late to change a booking. */
export const beforeItsTime =
  (
    key: string,
    { cancelBefore }: SlotRule,
    own?: FeatureGuard<AnyFeatureRow>,
  ): FeatureGuard<AnyFeatureRow> =>
  args => {
    const left = Date.parse(String(args.row[key])) - Date.now();
    const isLate =
      left < (cancelBefore === undefined ? 0 : durationOf(cancelBefore));
    if (!args.staff && isLate) {
      return cancelBefore === undefined || left < 0
        ? "It’s too late to change this."
        : `This can only be changed until ${inWords(cancelBefore)} before.`;
    }

    return own ? own(args) : true;
  };

/** What the form calls a slot column without a `label` of its own. */
export const slotLabel = (key: string): string =>
  ["at", "slot", "starts", "startsAt", "when"].includes(key)
    ? "Time"
    : humanize(key);
