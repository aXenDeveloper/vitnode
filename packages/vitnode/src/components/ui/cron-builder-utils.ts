/** The five fields of a cron expression, in the order they are written. */
export const CRON_FIELDS = [
  "minute",
  "hour",
  "day",
  "month",
  "weekday",
] as const;

export type CronField = (typeof CRON_FIELDS)[number];

const LIMITS: Record<CronField, { max: number; min: number }> = {
  day: { max: 31, min: 1 },
  hour: { max: 23, min: 0 },
  minute: { max: 59, min: 0 },
  month: { max: 12, min: 1 },
  // 7 is Sunday too.
  weekday: { max: 7, min: 0 },
};

const NAMES: Partial<Record<CronField, readonly string[]>> = {
  month: [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ],
  weekday: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"],
};

/** What every field allows, as sorted values. Weekdays run from 0, Sunday. */
export interface CronSchedule {
  expression: string;
  /** True when both day fields are restricted: either one starts a run. */
  matchesEitherDay: boolean;
  values: Record<CronField, number[]>;
}

const toNumber = (text: string, field: CronField) => {
  const name = NAMES[field]?.indexOf(text.toLowerCase()) ?? -1;
  if (name >= 0) return name + (field === "month" ? 1 : 0);

  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
};

const readItem = (item: string, field: CronField): null | number[] => {
  const { max, min } = LIMITS[field];
  const size = field === "weekday" ? 7 : max - min + 1;
  const [span, stepText, ...extra] = item.split("/");
  if (extra.length) return null;

  let from = min;
  let to = field === "weekday" ? 6 : max;
  if (span !== "*") {
    const ends = span.split("-");
    if (ends.length > 2) return null;
    from = toNumber(ends[0], field);
    if (ends.length === 2) {
      // Sunday closes the week in a range such as `fri-sun`.
      const isSunday = field === "weekday" && /^sun$/i.test(ends[1]);
      to = isSunday ? 7 : toNumber(ends[1], field);
    } else if (stepText === undefined) {
      // `5/15` counts from 5 to the end of the field instead.
      to = from;
    }
    if (!(from >= min && from <= to && to <= max)) return null;
  }

  const step =
    stepText === undefined
      ? 1
      : /^\d+$/.test(stepText)
        ? Number(stepText)
        : Number.NaN;
  if (!(step >= 1 && step <= size)) return null;

  const values: number[] = [];
  for (let value = from; value <= to; value += step) {
    values.push(field === "weekday" ? value % 7 : value);
  }

  return values;
};

/** The sorted values a field allows, or `null` when it can't be read. */
export const readCronField = (
  text: string,
  field: CronField,
): null | number[] => {
  const values = new Set<number>();
  for (const item of text.split(",")) {
    const read = readItem(item, field);
    if (!read) return null;
    for (const value of read) values.add(value);
  }

  return [...values].sort((a, b) => a - b);
};

/** Reads five fields: numbers, ranges, lists, steps and English short names. */
export const readCron = (fields: readonly string[]): CronSchedule | null => {
  if (fields.length !== CRON_FIELDS.length) return null;
  const values: Partial<CronSchedule["values"]> = {};
  for (const [index, field] of CRON_FIELDS.entries()) {
    const read = readCronField(fields[index], field);
    if (!read) return null;
    values[field] = read;
  }
  const isOpen = (text: string) => text.split(",")[0] === "*";

  return {
    expression: fields.join(" "),
    matchesEitherDay: !isOpen(fields[2]) && !isOpen(fields[4]),
    values: values as CronSchedule["values"],
  };
};

export const splitCron = (expression: string) => expression.trim().split(/\s+/);

const DAY_MS = 86_400_000;

/** Whether a calendar day, held as midnight UTC, has any runs. */
export const runsOnDay = (
  { matchesEitherDay, values }: CronSchedule,
  date: Date,
) => {
  if (!values.month.includes(date.getUTCMonth() + 1)) return false;
  const day = values.day.includes(date.getUTCDate());
  const weekday = values.weekday.includes(date.getUTCDay());

  return matchesEitherDay ? day || weekday : day && weekday;
};

// 29 February can be 8 years away, across a century without a leap day.
const SEARCH_DAYS = 366 * 8;

/**
 * Monday to Sunday of the first week with a run on or after `today`, or
 * `null` when the schedule never runs, such as on 31 February.
 */
export const nextCronWeek = (schedule: CronSchedule, today: Date) => {
  for (let offset = 0; offset < SEARCH_DAYS; offset++) {
    const date = new Date(today.getTime() + offset * DAY_MS);
    if (!runsOnDay(schedule, date)) continue;
    const monday = date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS;

    return Array.from(
      { length: 7 },
      (_, index) => new Date(monday + index * DAY_MS),
    );
  }

  return null;
};

export type CronFrequency =
  | { count: number; unit: "month" | "week" }
  | { count: number; unit: "year"; year: number };

/** How many runs the schedule makes in the longest period that never varies. */
export const cronFrequency = (
  schedule: CronSchedule,
  year: number,
): CronFrequency => {
  const { day, hour, minute, month, weekday } = schedule.values;
  const perDay = hour.length * minute.length;
  const everyMonth = month.length === 12;
  const everyDay = day.length === 31;
  const everyWeekday = weekday.length === 7;

  if (everyMonth && schedule.matchesEitherDay && (everyDay || everyWeekday)) {
    return { count: perDay * 7, unit: "week" };
  }
  if (everyMonth && everyDay && !schedule.matchesEitherDay) {
    return { count: perDay * weekday.length, unit: "week" };
  }
  // Every month has 28 days.
  if (
    everyMonth &&
    everyWeekday &&
    !schedule.matchesEitherDay &&
    (day.at(-1) ?? 0) <= 28
  ) {
    return { count: perDay * day.length, unit: "month" };
  }

  let days = 0;
  for (
    let time = Date.UTC(year, 0, 1);
    time < Date.UTC(year + 1, 0, 1);
    time += DAY_MS
  ) {
    if (runsOnDay(schedule, new Date(time))) days++;
  }

  return { count: days * perDay, unit: "year", year };
};

/** `n` when the values are every n-th one of a period that n divides evenly. */
export const evenStep = (values: readonly number[], size: number) => {
  const step = size / values.length;

  return Number.isInteger(step) &&
    values.every((value, index) => value === index * step)
    ? step
    : null;
};

/** Whether the values follow each other without a gap. */
export const isUnbroken = (values: readonly number[]) =>
  values.every(
    (value, index) => index === 0 || value === values[index - 1] + 1,
  );
