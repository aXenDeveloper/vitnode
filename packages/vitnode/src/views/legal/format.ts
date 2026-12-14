/**
 * A legal date with its time zone spelled out ("June 1, 2027 at 09:00 CEST"):
 * effective dates must be unambiguous, so never relative. Uses explicit
 * fields because `Intl` rejects `dateStyle`/`timeStyle` with `timeZoneName`.
 */
export const formatLegalDate = (
  value: Date | string,
  locale: string,
  timeZone?: string,
): string =>
  new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(typeof value === "string" ? new Date(value) : value);

/**
 * A legal date without the time ("Jan 1, 2027"), for dense lists and cards
 * that link to the version, where {@link formatLegalDate} gives the exact
 * moment and time zone.
 */
export const formatLegalDay = (value: Date | string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
    typeof value === "string" ? new Date(value) : value,
  );

/** A language's name in the reader's language, else its code. */
export const languageName = (code: string, locale: string): string => {
  try {
    return (
      new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code
    );
  } catch {
    return code;
  }
};
