/** Core's own id, spelled here so the generator does not import app config. */
export const CORE_PLUGIN_ID = "@vitnode/core";

/**
 * Core's locale files, in the same shape a plugin declares. Core is not a
 * configured plugin, so its entry in `package-messages.gen.ts` does not depend
 * on an app's plugin list. `core-locale-files.test.ts` holds this to what the
 * package ships.
 */
export const CORE_LOCALE_FILES: Record<string, string> = {
  en: "@vitnode/core/locales/en.json",
};
