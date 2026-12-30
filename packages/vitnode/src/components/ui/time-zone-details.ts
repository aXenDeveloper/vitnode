import { timeZoneCountry } from "./time-zone-countries";
import { timeZoneLabel } from "./time-zone-picker-utils";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** What one row of the time zone picker shows and searches. */
export interface TimeZoneDetails {
  /** Short name such as PST, where English has one. */
  abbreviation?: string;
  city: string;
  clock: string;
  country?: string;
  isDay: boolean;
  /** Minutes ahead of UTC. */
  offset: number;
  /** The wall clock as a UTC timestamp, to compare zones and dates. */
  wall: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

// One English formatter per zone gives both the wall clock and the short name.
// Creating them is the slow part, so they outlive the list.
const zoneFormatter = (zone: string) => {
  const cached = formatters.get(zone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
    minute: "numeric",
    month: "numeric",
    timeZone: zone,
    timeZoneName: "short",
    year: "numeric",
  });
  formatters.set(zone, formatter);

  return formatter;
};

/** Reads zones at one instant in the reader's language. */
export const timeZoneReader = (instant: Date, locale: string) => {
  const at = Math.floor(instant.getTime() / MINUTE) * MINUTE;
  const clock = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const countries = new Intl.DisplayNames(locale, { type: "region" });

  return (zone: string): null | TimeZoneDetails => {
    let parts: Intl.DateTimeFormatPart[];
    try {
      parts = zoneFormatter(zone).formatToParts(at);
    } catch {
      // A profile may contain a newer IANA identifier than this browser knows.
      return null;
    }
    const read = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find(part => part.type === type)?.value ?? "";
    const wall = Date.UTC(
      Number(read("year")),
      Number(read("month")) - 1,
      Number(read("day")),
      Number(read("hour")),
      Number(read("minute")),
    );
    const hour = Number(read("hour"));
    const short = read("timeZoneName");
    const label = timeZoneLabel(zone);
    const country = timeZoneCountry(label.replaceAll(" ", "_"));

    return {
      abbreviation: /^(?:GMT|UTC)/.test(short) ? undefined : short,
      city: label.slice(label.lastIndexOf("/") + 1),
      clock: clock.format(wall),
      country: country && countries.of(country),
      isDay: hour >= 6 && hour < 18,
      offset: (wall - at) / MINUTE,
      wall,
    };
  };
};

/** Whole days between two wall clocks: 1 when it's already tomorrow there. */
export const dayDifference = (there: number, here: number): number =>
  Math.floor(there / DAY) - Math.floor(here / DAY);

/** For example UTC, UTC+05:30 or UTC-03:00. */
export const offsetLabel = (offset: number): string => {
  if (offset === 0) return "UTC";
  const minutes = Math.abs(offset);
  const pad = (value: number) => String(value).padStart(2, "0");

  return `UTC${offset < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
};

// "gmt+05:30", "UTC +5:30" and "+5:30" are the same search.
const shortOffset = (text: string) =>
  text
    .replace(/^(?:utc|gmt)\s*/, "")
    .replace("\u2212", "-")
    .replace(/^([+-])0(?=\d)/, "$1")
    .replace(/:0*$/, "");

const fold = (text: string) =>
  text
    .replaceAll("_", " ")
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase();

/**
 * How well a zone answers the search: 0 for the best match, `null` for none.
 * Finds cities, countries, regions, former names, short names and offsets.
 */
export const matchTimeZone = (
  query: string,
  zone: string,
  details?: null | TimeZoneDetails,
): null | number => {
  const search = fold(query.trim());
  if (/^(?:(?:utc|gmt)\s*)?[+\u2212-]/.test(search)) {
    if (!details) return null;
    const wanted = shortOffset(search);
    const offset = shortOffset(offsetLabel(details.offset).toLowerCase());
    if (offset === wanted) return 0;

    return offset.startsWith(wanted) ? 1 : null;
  }
  const texts = [
    details?.city,
    details?.country,
    details?.abbreviation,
    timeZoneLabel(zone),
    zone,
    details && offsetLabel(details.offset),
    details?.offset === 0 && "GMT",
  ]
    .filter(text => typeof text === "string")
    .map(fold);
  if (texts.includes(search)) return 0;
  if (texts.some(text => text.startsWith(search))) return 1;

  return texts.some(text => text.includes(search)) ? 2 : null;
};
