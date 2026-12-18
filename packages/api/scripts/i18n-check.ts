import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { Ui } from "./cli/ui/ui.js";

import { EXIT_CODE, ValidationError } from "./cli/errors.js";
import { getConfig } from "./get-config.js";
import {
  appOwnedIds,
  flattenKeys,
  listAppLocaleFiles,
  loadI18nConfig,
  packageLocaleRoots,
} from "./i18n-shared.js";
import { findRepoRoot } from "./shared/file-utils.js";

const MAX_LISTED_KEYS = 8;

const readKeys = (
  filePath: string,
  onError: (message: string) => void,
): null | string[] => {
  if (!existsSync(filePath)) return null;

  try {
    return flattenKeys(JSON.parse(readFileSync(filePath, "utf-8")));
  } catch (error) {
    onError(`  Could not parse ${filePath}: ${String(error)}`);

    return [];
  }
};

/**
 * `vitnode i18n check` - which translations are missing, unknown or never
 * loaded.
 *
 * A missing or unloadable file always fails. Key-level gaps fall back to the
 * default locale at runtime, so they only fail with `ci` - the switch a
 * pipeline uses to hold translations to the same bar as the build.
 */
export const i18nCheck = async ({
  ci = false,
  cwd,
  ui,
}: {
  ci?: boolean;
  cwd: string;
  ui: Ui;
}): Promise<number> => {
  const { colors } = ui;
  const red = colors.error;
  const yellow = colors.warning;
  const green = colors.success;
  const dim = colors.muted;
  const say = (text: string) => {
    ui.line(text);
  };
  const appDir = cwd;
  const repoRoot = findRepoRoot(appDir);

  // The app's own message loaders live in the server-only config now, because
  // the shared one is browser-safe. Read from both, so an installation still on
  // the old shape - loaders inside `i18n.messages` - is measured correctly.
  const [
    { config, scope, defaultLocale, packageIds: getPackageIds },
    serverConfig,
  ] = await Promise.all([
    loadI18nConfig(cwd),
    getConfig({ baseDir: cwd, optional: true, type: "server.config" }),
  ]);
  const declared = (config.i18n?.locales ?? []).map(locale => locale.code);
  const appMessages = serverConfig?.messages ?? config.i18n?.messages ?? {};
  const packageIds = getPackageIds();
  const appFiles = listAppLocaleFiles(appDir);
  const overrides = new Map(
    appFiles.map(file => [`${file.pluginId}/${file.locale}`, file.path]),
  );
  const appIds = new Set(appOwnedIds(appFiles, packageIds));
  const pluginIds = [...packageIds, ...appIds];
  const locales = [
    ...new Set([...declared, ...appFiles.map(file => file.locale)]),
  ].filter(locale => locale !== defaultLocale);

  ui.note(
    `Checking ${packageIds.length} package(s) and ${appIds.size} app namespace(s) against ${locales.length || "no"} extra locale(s), default ${defaultLocale}.`,
  );
  ui.line();

  let missingTotal = 0;
  let problems = 0;
  // Hard errors (a missing or unloadable file) fail the command on their own;
  // softer key-level gaps only fail under `--ci`.
  let errors = 0;
  const declaredLocales = new Set(declared);

  const listKeys = (keys: string[]) => {
    for (const key of keys.slice(0, MAX_LISTED_KEYS)) say(dim(`      ${key}`));
    if (keys.length > MAX_LISTED_KEYS)
      say(dim(`      ... and ${keys.length - MAX_LISTED_KEYS} more`));
  };

  for (const pluginId of pluginIds) {
    // Resolve the package once, then union the scoped trees and the app override per locale.
    const roots = packageLocaleRoots(pluginId, { repoRoot, scope });
    const keysFor = (locale: string) => {
      const paths = roots.map(dir => join(dir, `${locale}.json`));
      const override = overrides.get(`${pluginId}/${locale}`);
      if (override) paths.push(override);
      const trees = paths
        .map(path => readKeys(path, message => say(red(message))))
        .filter(keys => keys !== null);
      return trees.length ? new Set(trees.flat()) : null;
    };
    const baseKeys = keysFor(defaultLocale);

    if (!baseKeys && appIds.has(pluginId)) {
      errors += 1;
      problems += 1;
      say(
        red(
          `  ${pluginId}: no "${defaultLocale}" messages - create src/locales/${pluginId}/${defaultLocale}.json, every other language is checked against it`,
        ),
      );
      continue;
    }

    if (!baseKeys) {
      // A resolved package can legitimately lack strings in this scope.
      if (roots.length > 0) {
        say(
          dim(`  ${pluginId}: no strings for this app - nothing to translate`),
        );
      } else {
        say(
          yellow(
            `  ${pluginId}: no "${defaultLocale}" messages found - is the package installed?`,
          ),
        );
        problems += 1;
      }
      continue;
    }

    for (const locale of locales) {
      const localeKeys = keysFor(locale);

      if (!localeKeys) {
        // A declared language with no file for this package is a hard error:
        // create the override (e.g. via `vitnode i18n:create`). An undeclared
        // locale just falls back, so leave it as a note.
        if (declaredLocales.has(locale)) {
          errors += 1;
          problems += 1;
          say(
            red(
              `  ${pluginId} · ${locale}: no locale file - create src/locales/${pluginId}/${locale}.json`,
            ),
          );
        } else {
          say(
            dim(
              `  ${pluginId} · ${locale}: not translated, falls back to ${defaultLocale}`,
            ),
          );
        }
        continue;
      }

      const missing = [...baseKeys.difference(localeKeys)];
      const unknown = [...localeKeys.difference(baseKeys)];

      if (missing.length === 0 && unknown.length === 0) {
        say(green(`  ${pluginId} · ${locale}: complete`));
        continue;
      }

      if (missing.length > 0) {
        missingTotal += missing.length;
        problems += 1;
        say(
          yellow(
            `  ${pluginId} · ${locale}: ${missing.length} key(s) missing, falling back to ${defaultLocale}`,
          ),
        );
        listKeys(missing);
      }

      if (unknown.length > 0) {
        problems += 1;
        say(
          yellow(
            `  ${pluginId} · ${locale}: ${unknown.length} key(s) unknown to ${defaultLocale} - typo or leftover?`,
          ),
        );
        listKeys(unknown);
      }
    }
  }

  // A file nobody imports is invisible at runtime - the usual reason a
  // translation "does not apply".
  for (const file of appFiles) {
    const wired = appMessages[file.locale]?.[file.pluginId];
    const location = relative(appDir, file.path);

    if (!wired) {
      errors += 1;
      problems += 1;
      say(
        red(
          `  ${location} is never loaded - add \`"${file.pluginId}": () => import("./${file.pluginId}/${file.locale}.json")\` under \`"${file.locale}"\` in \`src/locales/app.ts\`.`,
        ),
      );
    } else if (declared.length > 0 && !declaredLocales.has(file.locale)) {
      errors += 1;
      problems += 1;
      say(red(`  ${location} uses a locale that is not in \`i18n.locales\`.`));
    }
  }

  ui.line();

  if (problems === 0) {
    ui.success("Everything is translated. Nice.");
    ui.line();

    return EXIT_CODE.ok;
  }

  const summary = `${problems} issue(s)${errors > 0 ? `, ${errors} error(s)` : ""}, ${missingTotal} untranslated key(s).`;

  // Missing/unloadable files always fail; key-level gaps only fail under --ci.
  if (errors > 0 || ci) {
    throw new ValidationError(summary, {
      hint:
        errors > 0
          ? undefined
          : "--ci fails on missing keys; without it they only warn, and fall back to the default locale.",
    });
  }

  ui.warning(summary);
  ui.line();

  return EXIT_CODE.ok;
};
