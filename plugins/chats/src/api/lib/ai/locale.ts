const LANGUAGE_NAMES = new Intl.DisplayNames(["en"], {
  fallback: "none",
  type: "language",
});
const LOCALE_PATTERN =
  /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/u;

/**
 * The canonical form of a language code from the browser (`pt-br` → `pt-BR`), or
 * `null` for one nobody knows. It goes into the prompt, so free text must not
 * pass.
 */
export const parseLocale = (value: string): null | string => {
  try {
    const [locale] = Intl.getCanonicalLocales(value);

    return LOCALE_PATTERN.test(locale) && LANGUAGE_NAMES.of(locale)
      ? locale
      : null;
  } catch {
    return null;
  }
};
