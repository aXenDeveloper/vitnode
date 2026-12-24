const pad = (part: number) => String(part).padStart(2, "0");

/** Serializes minutes since midnight without applying a time zone. */
export const timeString = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** Reads the wire format only. Free-form input is handled separately. */
export const timeMinutes = (value?: string) =>
  value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
    : undefined;

/** Formats wall times in the UI language and accepts compact or separated digits. */
export const createTimeFormat = (locale: string, hourCycle?: 12 | 24) => {
  const formatter = new Intl.DateTimeFormat(locale, {
    hour: hourCycle === 24 ? "2-digit" : "numeric",
    hourCycle: hourCycle === 24 ? "h23" : hourCycle === 12 ? "h12" : undefined,
    minute: "2-digit",
    numberingSystem: "latn",
    timeZone: "UTC",
  });
  const format = (minutes: number) => formatter.format(minutes * 60_000);
  const normalize = (text: string) =>
    text
      .trim()
      .toLowerCase()
      .replace(/[\u200e\u200f]/g, "");
  const period = (hours: number) => {
    const part = formatter
      .formatToParts(hours * 3_600_000)
      .find(item => item.type === "dayPeriod");
    return part && normalize(part.value);
  };
  const periods = [period(9), period(21)];

  const parse = (input: string) => {
    let text = normalize(input);
    let half: number | undefined;
    for (const [index, marker] of [...periods, "am", "pm"].entries()) {
      if (marker && (text.endsWith(marker) || text.startsWith(marker))) {
        half = index % 2;
        text = text.replace(marker, "").trim();
        break;
      }
    }
    const match = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(text);
    if (!match) return undefined;
    let hours = Number(match[1]);
    const minutes = Number(match[2] ?? 0);
    if (hours > 23 || minutes > 59) return undefined;
    if (half !== undefined) {
      if (hours < 1 || hours > 12) return undefined;
      hours = (hours % 12) + half * 12;
    }
    return hours * 60 + minutes;
  };

  return { format, parse };
};
