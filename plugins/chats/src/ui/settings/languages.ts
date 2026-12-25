/** Languages offered as "Never translate", beside the ones the site is in. */
const COMMON_LANGUAGES = [
  "ar",
  "bg",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "es",
  "et",
  "fa",
  "fi",
  "fr",
  "he",
  "hi",
  "hr",
  "hu",
  "id",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "nl",
  "no",
  "pl",
  "pt",
  "ro",
  "ru",
  "sk",
  "sl",
  "sr",
  "sv",
  "th",
  "tr",
  "uk",
  "vi",
  "zh",
];

/** A language's name in the reader's own language. */
export const languageName = (code: string, locale: string): string => {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(code);

    return name
      ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
      : code;
  } catch {
    return code;
  }
};

/** Language codes to choose from, sorted by their name in `locale`. */
export const languageChoices = (
  siteLocales: readonly string[],
  locale: string,
): { label: string; value: string }[] =>
  [...new Set([...siteLocales, ...COMMON_LANGUAGES])]
    .map(value => ({ label: languageName(value, locale), value }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
