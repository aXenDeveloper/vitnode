const WEEK = 7 * 86400000;

/** A local civil minute in a named time zone. */
export const wallTime = (date: Date, timeZone: string) => {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = Object.fromEntries(
    format.formatToParts(date).map(part => [part.type, part.value]),
  );

  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

/** Keep the same wall clock through daylight saving changes. Reject gaps. */
export const weekly = (start: string, zone: string, weeks: number) => {
  const epoch = Date.parse(`${start}:00Z`);
  if (
    !Number.isFinite(epoch) ||
    new Date(epoch).toISOString().slice(0, 16) !== start ||
    !Number.isInteger(weeks) ||
    weeks < 1 ||
    weeks > 12
  ) {
    throw new RangeError("Invalid calendar date or repeat count");
  }

  return Array.from({ length: weeks }, (_, i) => {
    const target = epoch + WEEK * i;
    let instant = target;
    for (let attempt = 0; attempt < 4; attempt++) {
      const wall = wallTime(new Date(instant), zone);
      const delta = target - Date.parse(`${wall}:00Z`);
      if (delta === 0) return new Date(instant);
      instant += delta;
    }
    throw new RangeError("Local time does not exist in this zone");
  });
};

const stamp = (date: Date) =>
  date.toISOString().replaceAll(/[-:]/g, "").slice(0, 15) + "Z";

const escapeText = (text: string) =>
  text
    .replaceAll("\\", "\\\\")
    .replaceAll(/\r\n|\r|\n/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");

const encoder = new TextEncoder();
const fold = (line: string) => {
  let bytes = 0;
  let result = "";
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += size;
  }

  return result;
};

/** A portable snapshot of one occurrence, with UTC instants and folded UTF-8 lines. */
export const iCalendar = (
  event: {
    detail: string;
    id: number;
    minutes: number;
    place: string;
    revision: number;
    starts: string;
    title: string;
  },
  host: string,
) => {
  const start = new Date(event.starts);

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VitNode//Calendar//EN",
    "BEGIN:VEVENT",
    `UID:calendar-${event.id}@${host}`,
    `SEQUENCE:${event.revision}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + event.minutes * 60000))}`,
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(event.place)}`,
    `DESCRIPTION:${escapeText(event.detail)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
};
