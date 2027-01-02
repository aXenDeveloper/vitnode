import type { ColumnSpec } from "./columns";

import { offsetAt } from "../lib/time-zone";
import { todayIn } from "./schema";

/** What a date column takes in a `where` besides one day. */
export type FeatureWhen = "past" | "upcoming";

/** Whether a value of a `where` is about now, and not one value of the column. */
export const isWhen = (
  column: Pick<ColumnSpec, "kind"> | undefined,
  value: unknown,
): value is FeatureWhen =>
  (column?.kind === "date" || column?.kind === "datetime") &&
  (value === "past" || value === "upcoming");

/** The moment a clock on the wall shows `time` on a day, as milliseconds. */
export const momentAt = (
  day: string,
  /** `"18:00"` */
  time: string,
  timeZone: string,
): number => {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const first = asUtc - offsetAt(asUtc, timeZone);

  // Once more with the offset of that moment: the night the clocks change.
  return asUtc - offsetAt(first, timeZone);
};

/** Whether a stored value is past or upcoming right now. */
export const isAtThatTime = (
  { kind }: Pick<ColumnSpec, "kind">,
  value: unknown,
  when: FeatureWhen,
  timeZone: string,
): boolean => {
  if (typeof value !== "string" && !(value instanceof Date)) return false;
  const isUpcoming =
    kind === "date"
      ? String(value) >= todayIn(timeZone)
      : new Date(value).getTime() >= Date.now();

  return isUpcoming === (when === "upcoming");
};

/**
 * Whether the pages of a table list all of it: one without `where`, or one for
 * what is upcoming and one for what is past.
 */
export const listWhole = (
  pages: readonly {
    readonly table: string;
    readonly where: Readonly<Record<string, unknown>>;
  }[],
  table: string,
): boolean => {
  const conditions = pages
    .filter(page => page.table === table)
    .map(({ where }) => Object.entries(where));
  const has = (key: string, when: FeatureWhen) =>
    conditions.some(
      ([first, ...rest]) =>
        first !== undefined &&
        rest.length === 0 &&
        first[0] === key &&
        first[1] === when,
    );

  return conditions.some(
    ([first]) =>
      first === undefined ||
      (first[1] === "upcoming" &&
        has(first[0], "upcoming") &&
        has(first[0], "past")),
  );
};
