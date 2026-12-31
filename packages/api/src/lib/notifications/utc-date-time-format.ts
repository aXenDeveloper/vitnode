const formats = new Map<string, Intl.DateTimeFormat>();

/** A date and time in UTC for one locale. Kept, because building one is slow. */
export const utcDateTimeFormat = (locale: string): Intl.DateTimeFormat => {
  let format = formats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });
    formats.set(locale, format);
  }

  return format;
};
