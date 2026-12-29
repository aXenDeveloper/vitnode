import { type LocalDate, offsetAt, wallClockAt } from "../time-zone";

export {
  canonicalTimeZone,
  isValidTimeZone,
  type LocalDate,
} from "../time-zone";

export type DigestMode = "daily" | "weekly";

export interface DigestPeriod {
  end: Date;
  key: string;
  start: Date;
}

export const zonedHourToUtc = (
  date: LocalDate,
  hour: number,
  timeZone: string,
): Date => {
  const wall = Date.UTC(date.year, date.month - 1, date.day, hour);
  const before = offsetAt(wall - 12 * 60 * 60 * 1000, timeZone);
  const after = offsetAt(wall + 12 * 60 * 60 * 1000, timeZone);

  if (before === after) return new Date(wall - before);

  // The larger offset gives the first instant of a repeated hour.
  for (const offset of [Math.max(before, after), Math.min(before, after)]) {
    if (offsetAt(wall - offset, timeZone) === offset)
      return new Date(wall - offset);
  }

  // A skipped hour advances by the size of the gap.
  return new Date(wall - before);
};

const addDays = (date: LocalDate, days: number): LocalDate => {
  const shifted = new Date(
    Date.UTC(date.year, date.month - 1, date.day + days),
  );

  return {
    day: shifted.getUTCDate(),
    month: shifted.getUTCMonth() + 1,
    year: shifted.getUTCFullYear(),
  };
};

const formatLocalDate = (date: LocalDate): string =>
  `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;

export const latestEndedDigestPeriod = ({
  hour,
  mode,
  now,
  timeZone,
  weekday,
}: {
  hour: number;
  mode: DigestMode;
  now: Date;
  timeZone: string;
  weekday: number;
}): DigestPeriod => {
  const today = wallClockAt(now, timeZone);
  let date: LocalDate = today;

  if (mode === "weekly") {
    date = addDays(today, -((today.weekday - weekday + 7) % 7));
  }

  const step = mode === "daily" ? 1 : 7;
  let end = zonedHourToUtc(date, hour, timeZone);
  if (end.getTime() > now.getTime()) {
    date = addDays(date, -step);
    end = zonedHourToUtc(date, hour, timeZone);
  }

  return {
    end,
    key: formatLocalDate(date),
    start: zonedHourToUtc(addDays(date, -step), hour, timeZone),
  };
};
