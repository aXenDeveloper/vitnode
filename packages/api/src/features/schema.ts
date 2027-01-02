import { z } from "zod";

import type { ColumnSpec } from "./columns";

import { isPhosphorIconName, isSingleEmoji } from "../lib/emoji-icon";
import { wallClockAt } from "../lib/time-zone";
import { humanize, WEEKDAYS } from "./columns";

const DAY = 86_400_000;
/** Different products in one cart. */
const MAX_LINES = 50;
/** The largest `integer` of Postgres. */
const MAX_ID = 2_147_483_647;
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** An ISO moment with its offset; without one it would mean another time on each server. */
const MOMENT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Today as `YYYY-MM-DD` in a time zone. */
export const todayIn = (timeZone: string, now = new Date()): string => {
  const { day, month, year } = wallClockAt(now, timeZone);

  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
};

/** `day` moved by whole days. */
export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);

const FROM = { now: 0, today: 0, tomorrow: 1 } as const;

/** How many days ahead a date column starts. */
export const daysAhead = (from: NonNullable<ColumnSpec["from"]>): number =>
  typeof from === "number" ? from : FROM[from];

/** Whether the column leaves this day's weekday out. */
export const isClosed = (
  { closed = [] }: Pick<ColumnSpec, "closed">,
  day: string,
): boolean =>
  closed.includes(WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]);

const DAY_NAMES = {
  Fri: "Friday",
  Mon: "Monday",
  Sat: "Saturday",
  Sun: "Sunday",
  Thu: "Thursday",
  Tue: "Tuesday",
  Wed: "Wednesday",
} as const;

/** The first and last day a date column accepts, `null` where it has no limit. */
export const dayLimits = (
  column: Pick<ColumnSpec, "from" | "maxDays">,
  today: string,
): { first: null | string; last: null | string } => ({
  first:
    column.from === undefined ? null : addDays(today, daysAhead(column.from)),
  last: column.maxDays === undefined ? null : addDays(today, column.maxDays),
});

const isCalendarDay = (value: string): boolean =>
  CALENDAR_DAY.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  addDays(value, 0) === value;

const dateSchema = (column: ColumnSpec, label: string, today: string) => {
  const { first, last } = dayLimits(column, today);
  const ahead = daysAhead(column.from ?? 0);

  return z
    .string({ error: `${label}: pick a date.` })
    .refine(isCalendarDay, `${label}: pick a date.`)
    .refine(
      value => first === null || value >= first,
      ahead > 1
        ? `${label} must be at least ${String(ahead)} days ahead.`
        : ahead === 1
          ? `${label} must be tomorrow or later.`
          : `${label} can’t be in the past.`,
    )
    .refine(
      value => last === null || value <= last,
      `${label} can be at most ${String(column.maxDays)} days ahead.`,
    )
    .refine(
      value => !isClosed(column, value),
      `${label} can’t be a ${(column.closed ?? []).map(day => DAY_NAMES[day]).join(" or ")}.`,
    );
};

const momentSchema = (column: ColumnSpec, label: string) =>
  z
    .string({ error: `${label}: pick a date and time.` })
    .refine(
      value => MOMENT.test(value) && !Number.isNaN(Date.parse(value)),
      `${label}: pick a date and time.`,
    )
    .refine(
      value => column.from === undefined || Date.parse(value) >= Date.now(),
      `${label} can’t be in the past.`,
    )
    .refine(
      value =>
        column.maxDays === undefined ||
        Date.parse(value) <= Date.now() + column.maxDays * DAY,
      `${label} can be at most ${String(column.maxDays)} days ahead.`,
    );

const numberSchema = (column: ColumnSpec, label: string) => {
  const { decimals = 2, max = 999_999_999, min } = column;
  const whole = column.kind !== "number";
  let schema = z
    .number({ error: `${label}: enter a number.` })
    .max(max, `${label} can be at most ${String(max)}.`);
  if (min !== undefined) {
    schema = schema.min(min, `${label} must be at least ${String(min)}.`);
  }

  return schema.refine(
    value => Number(value.toFixed(whole ? 0 : decimals)) === value,
    whole
      ? `${label} must be a whole number.`
      : `${label} can have ${String(decimals)} digits after the point.`,
  );
};

const textSchema = (column: ColumnSpec, label: string) => {
  const { max = 200, min = column.optional ? 0 : 1 } = column;

  return z
    .string({ error: `${label} is required.` })
    .trim()
    .min(
      min,
      min === 1
        ? `${label} is required.`
        : `${label} needs at least ${String(min)} characters.`,
    )
    .max(max, `${label} can be at most ${String(max)} characters.`);
};

/**
 * The check of a value a column holds, with messages a member can act on. The
 * form and the server use the same one.
 */
export const valueSchema = (
  key: string,
  column: ColumnSpec,
  today: string,
): z.ZodType => {
  const label = column.label ?? humanize(key);

  switch (column.kind) {
    case "cart":
      return z
        .array(
          z.object({
            id: z.number().int().positive().max(MAX_ID),
            quantity: z
              .number({ error: `${label}: enter how many.` })
              .int(`${label}: enter a whole number.`)
              .min(1, `${label}: take at least one of each.`)
              .max(
                column.max ?? 99,
                `${label}: at most ${String(column.max ?? 99)} of each.`,
              ),
          }),
          { error: `${label}: choose something first.` },
        )
        .min(1, `${label}: choose something first.`)
        .max(
          MAX_LINES,
          `${label}: at most ${String(MAX_LINES)} different ones.`,
        )
        .refine(
          lines => new Set(lines.map(({ id }) => id)).size === lines.length,
          `${label}: each one once, with a quantity.`,
        );
    case "choice":
      return z.enum(column.options as [string, ...string[]], {
        error: `${label}: choose one of ${(column.options ?? []).join(", ")}.`,
      });
    case "date":
      return dateSchema(column, label, today);
    case "datetime":
      return momentSchema(column, label);
    case "flag":
      return z.boolean({ error: `${label}: choose yes or no.` });
    case "image":
      // The id of an upload, or the address a row has already.
      return z.union(
        [z.number().int().positive().max(MAX_ID), z.string().min(1).max(1000)],
        { error: `${label}: choose a picture.` },
      );
    case "int":
    case "number":
    case "rating":
      return numberSchema(column, label);
    case "member":
      return z
        .number({ error: `${label}: choose a member from the list.` })
        .int()
        .positive()
        .max(MAX_ID);
    case "ref":
      if (column.by !== undefined) {
        return z
          .string({ error: `${label} is required.` })
          .trim()
          .min(1, `${label} is required.`)
          .max(200, `${label}: this one isn’t valid.`);
      }

      return z
        .number({ error: `${label}: choose one from the list.` })
        .int()
        .positive();
    case "text":
      return textSchema(column, label);
  }
};

/** {@link valueSchema}, or `null` for a column that may be empty. */
export const columnSchema = (
  key: string,
  column: ColumnSpec,
  today: string,
): z.ZodType => {
  const schema = valueSchema(key, column, today);

  return column.optional ? schema.nullable() : schema;
};

/** A file of `public/`, from the root of the site and nowhere else. */
const PUBLIC_FILE = /^\/(?!\/)(?!.*\.\.)[\w./@%+-]+$/;

/** Whether `seed` may use this as a picture: an icon name, an emoji or `/file`. */
export const isStartingPicture = (value: unknown): boolean =>
  typeof value === "string" &&
  value.length <= 1000 &&
  (isPhosphorIconName(value) ||
    isSingleEmoji(value) ||
    PUBLIC_FILE.test(value));

/** A computed value as its column stores it: money has two decimals. */
export const roundedFor = (
  { decimals = 2, kind }: Pick<ColumnSpec, "decimals" | "kind">,
  value: unknown,
): unknown => {
  if (value === undefined) return null;
  if (typeof value !== "number" || (kind !== "number" && kind !== "int")) {
    return value;
  }
  const factor = 10 ** (kind === "int" ? 0 : decimals);

  // 1.005 is a little less than it says: half a cent goes up all the same.
  return (
    Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor
  );
};

/** An empty field of an optional column means no value. */
export const blankToNull = (value: unknown): unknown =>
  value === undefined || (typeof value === "string" && value.trim() === "")
    ? null
    : value;
