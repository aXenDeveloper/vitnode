import { isValidTimeZone, offsetAt, wallClockAt } from "../time-zone";

export { isValidTimeZone } from "../time-zone";

export type AiPeriodKind = "day" | "month";

export interface AiPeriod {
  end: Date;
  start: Date;
}

const zonedMidnight = (
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date => {
  const guess = Date.UTC(year, month - 1, day);
  const first = guess - offsetAt(guess, timeZone);

  return new Date(guess - offsetAt(first, timeZone));
};

const zoneOrUtc = (timeZone: string) =>
  isValidTimeZone(timeZone) ? timeZone : "UTC";

export const periodContaining = (
  now: Date,
  kind: AiPeriodKind,
  timeZone = "UTC",
): AiPeriod => {
  const zone = zoneOrUtc(timeZone);
  const { day, month, year } = wallClockAt(now, zone);

  if (kind === "day") {
    // Date.UTC in zonedMidnight normalizes month and year boundaries.
    return {
      start: zonedMidnight(year, month, day, zone),
      end: zonedMidnight(year, month, day + 1, zone),
    };
  }

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  return {
    start: zonedMidnight(year, month, 1, zone),
    end: zonedMidnight(nextYear, nextMonth, 1, zone),
  };
};

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

export const localDayOf = (date: Date, timeZone = "UTC"): string => {
  const zone = zoneOrUtc(timeZone);
  const { day, month, year } = wallClockAt(date, zone);

  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
};

export const localDayStart = (day: string, timeZone = "UTC"): Date => {
  const zone = zoneOrUtc(timeZone);
  const [year = 1970, month = 1, date = 1] = day.split("-").map(Number);

  return zonedMidnight(year, month, date, zone);
};
