export interface LocalDate {
  day: number;
  month: number;
  year: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
      minute: "numeric",
      month: "numeric",
      second: "numeric",
      timeZone,
      weekday: "short",
      year: "numeric",
    });
    const canonical = formatter.resolvedOptions().timeZone;
    const cached = formatters.get(canonical);
    if (cached) return cached;
    formatters.set(canonical, formatter);
  }

  return formatter;
};

export const canonicalTimeZone = (timeZone: string): null | string => {
  try {
    return formatterFor(timeZone).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

export const isValidTimeZone = (timeZone: string): boolean => {
  try {
    formatterFor(timeZone);

    return true;
  } catch {
    return false;
  }
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface WallClock extends LocalDate {
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

export const wallClockAt = (
  instant: Date | number,
  timeZone: string,
): WallClock => {
  const parts: Record<string, string> = {};
  for (const { type, value } of formatterFor(timeZone).formatToParts(instant)) {
    if (type !== "literal") parts[type] = value;
  }

  return {
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    month: Number(parts.month),
    second: Number(parts.second),
    weekday: WEEKDAYS.indexOf(parts.weekday ?? "Sun"),
    year: Number(parts.year),
  };
};

export const offsetAt = (instant: number, timeZone: string): number => {
  const wall = wallClockAt(instant, timeZone);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );

  return asUtc - Math.floor(instant / 1000) * 1000;
};
