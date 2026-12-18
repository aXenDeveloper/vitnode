/** Bumped when detection changes, so memoized results are recomputed. */
export const LANGUAGE_DETECTOR_VERSION = 1;

/** The primary subtag of a language code: `pt-BR` → `pt`. */
export const primaryLocale = (locale: string): string =>
  locale.split("-")[0].toLowerCase();
