import {
  existsSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";

import type { I18nContext } from "./i18n-shared.js";

import { EXIT_CODE } from "./cli/errors.js";
import { requireConfirmation } from "./cli/ui/prompts.js";
import { getConfig } from "./get-config.js";
import {
  APP_MESSAGES_FILE,
  findI18nSourceFile,
  listAppLocaleFiles,
  matchingBracket,
  noConfigError,
  resolveField,
} from "./i18n-shared.js";

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const removeLocaleFromConfig = (
  source: string,
  code: string,
): string => {
  const array = /locales\s*:\s*\[/.exec(source);
  if (array?.index === undefined) return source;

  const open = source.indexOf("[", array.index);
  const close = matchingBracket(source, open);
  if (close === -1) return source;

  const re = new RegExp(
    `[^\\S\\n]*\\{[^{}]*\\bcode\\s*:\\s*["']${escapeRegExp(code)}["'][^{}]*\\}[^\\S\\n]*,?\\n?`,
  );

  const body = source.slice(open, close + 1);
  const cleaned = body.replace(re, "");
  if (cleaned === body) return source;

  return source.slice(0, open) + cleaned + source.slice(close + 1);
};

export const removeMessagesFromConfig = (
  source: string,
  code: string,
): string => {
  const key = escapeRegExp(code);
  const re = new RegExp(
    `[^\\S\\n]*(?<![\\w$-])["']?${key}["']?\\s*:\\s*\\{[^{}]*\\}[^\\S\\n]*,?\\n?`,
  );

  return source.replace(re, "");
};

/**
 * `vitnode i18n delete [code]` - removes a language: its translation files,
 * and its entries in the i18n config. Asks before deleting anything; in a
 * script, `yes` is that answer.
 */
export const i18nDelete = async ({
  code: provided,
  context,
  yes = false,
}: {
  code?: string;
  context: I18nContext;
  yes?: boolean;
}): Promise<number> => {
  const { cwd, prompter, ui } = context;
  const { colors } = ui;
  const appDir = cwd;

  const webConfig = await getConfig({ baseDir: cwd, optional: true });
  const config =
    webConfig ??
    (await getConfig({ baseDir: cwd, optional: true, type: "api.config" }));

  if (!config) throw noConfigError();

  const defaultLocale = config.i18n?.defaultLocale ?? "en";
  const existingLocales = (config.i18n?.locales ?? []).map(locale => ({
    code: locale.code,
    name: locale.name,
  }));
  const appFiles = listAppLocaleFiles(appDir);
  // A language "exists" if it is declared or has any override file on disk.
  const present = new Set([
    ...existingLocales.map(locale => locale.code),
    ...appFiles.map(file => file.locale),
  ]);

  const validateCode = (value: string): null | string => {
    if (!value) return "A locale code is required.";
    if (value === "en") {
      return "English is the built-in fallback and can't be removed.";
    }
    if (value === defaultLocale) {
      return `"${defaultLocale}" is the default locale - change \`defaultLocale\` before removing it.`;
    }
    if (!present.has(value)) return `No language "${value}" found in this app.`;

    return null;
  };

  const sourceFile = findI18nSourceFile(appDir);
  const headingFor = (value: string): string => {
    const label = existingLocales.find(locale => locale.code === value)?.name;

    return label ? `${label} (${value})` : value;
  };

  const code = await resolveField({
    context,
    missingMessage: "Missing locale code. Run: vitnode i18n delete <code>",
    provided,
    question: "Locale code to remove",
    validate: validateCode,
  });

  // An import left behind for a deleted file fails the next build.
  const appMessagesPath = join(appDir, APP_MESSAGES_FILE);
  const appMessages = existsSync(appMessagesPath)
    ? readFileSync(appMessagesPath, "utf-8")
    : "";
  const updatedAppMessages = removeMessagesFromConfig(appMessages, code);

  // Show exactly what goes before anything does - deleting is not easily
  // undone.
  const selectedFiles = appFiles.filter(file => file.locale === code);
  ui.section(`About to remove ${headingFor(code)}`);
  for (const file of selectedFiles) {
    ui.note(`delete  ${relative(appDir, file.path)}`);
  }
  if (sourceFile) ui.note(`update  ${relative(appDir, sourceFile)}`);
  if (appMessages !== updatedAppMessages) {
    ui.note(`update  ${APP_MESSAGES_FILE}`);
  }
  ui.line();

  const confirmed = await requireConfirmation({
    message: `Remove ${headingFor(code)}?`,
    prompter,
    ui,
    yes,
  });

  if (!confirmed) {
    ui.note("Aborted, nothing was removed.");
    ui.line();

    return EXIT_CODE.ok;
  }

  const localesRoot = join(appDir, "src", "locales");
  const pruneEmptyDirs = (fromDir: string) => {
    let dir = fromDir;
    while (dir.startsWith(localesRoot) && dir !== localesRoot) {
      if (existsSync(dir) && readdirSync(dir).length === 0) {
        rmdirSync(dir);
        dir = dirname(dir);
      } else {
        break;
      }
    }
  };
  for (const file of selectedFiles) {
    unlinkSync(file.path);
    ui.line(colors.success(`  deleted  ${relative(appDir, file.path)}`));
    pruneEmptyDirs(dirname(file.path));
  }

  let stillListed = existingLocales.some(locale => locale.code === code);
  if (sourceFile) {
    const original = readFileSync(sourceFile, "utf-8");
    const withoutLocale = removeLocaleFromConfig(original, code);
    if (withoutLocale !== original) stillListed = false;
    const updated = removeMessagesFromConfig(withoutLocale, code);
    if (updated !== original) {
      writeFileSync(sourceFile, updated);
      ui.line(colors.success(`  updated  ${relative(appDir, sourceFile)}`));
    }
  }
  if (appMessages !== updatedAppMessages) {
    writeFileSync(appMessagesPath, updatedAppMessages);
    ui.line(colors.success(`  updated  ${APP_MESSAGES_FILE}`));
  }
  if (stillListed) {
    ui.line();
    ui.warning(
      `Couldn't edit ${sourceFile ? relative(appDir, sourceFile) : "the config"} automatically. Remove "${code}" from i18n.locales by hand.`,
    );
  }

  ui.line();
  ui.success(`${headingFor(code)} removed.`);
  ui.line();

  return EXIT_CODE.ok;
};
