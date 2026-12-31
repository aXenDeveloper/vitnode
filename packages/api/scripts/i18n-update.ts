import { writeFileSync } from "node:fs";

import type { Ui } from "./cli/ui/ui.js";

import { EXIT_CODE } from "./cli/errors.js";
import {
  flattenKeys,
  isPlainObject,
  loadI18nConfig,
  translationFiles,
} from "./i18n-shared.js";

const MAX_LISTED_KEYS = 8;

export const reconcileTree = (
  english: Record<string, unknown>,
  current: Record<string, unknown>,
): Record<string, unknown> => {
  const merge = (source: unknown, existing: unknown): unknown => {
    if (isPlainObject(source)) {
      const from = isPlainObject(existing) ? existing : {};

      return Object.fromEntries(
        Object.entries(source).map(([key, value]) => [
          key,
          merge(value, from[key]),
        ]),
      );
    }

    // English leaf: keep an existing leaf translation, otherwise seed English.
    return existing !== undefined && !isPlainObject(existing)
      ? existing
      : source;
  };

  return merge(english, current) as Record<string, unknown>;
};

/**
 * `vitnode i18n update` - brings every translation file in line with the
 * default locale: new keys are seeded in the default language, removed keys
 * are dropped, existing translations are kept.
 */
export const i18nUpdate = async ({
  cwd,
  ui,
}: {
  cwd: string;
  ui: Ui;
}): Promise<number> => {
  const { colors } = ui;
  const green = colors.success;
  const red = colors.error;
  const dim = colors.muted;
  const { defaultLocale, scope } = await loadI18nConfig(cwd);
  const { appFiles, readOverride } = translationFiles(
    cwd,
    defaultLocale,
    scope,
    ui,
  );

  if (appFiles.length === 0) {
    ui.note("No translation files to update.");
    ui.line();

    return EXIT_CODE.ok;
  }

  const keysByPlugin = new Map<string, Set<string>>();
  ui.note(
    `Syncing ${appFiles.length} translation file(s) against ${defaultLocale}.`,
  );
  ui.line();

  let addedTotal = 0;
  let removedTotal = 0;
  let changed = 0;

  for (const file of appFiles) {
    const input = readOverride(file);
    if (!input) continue;
    const { current, english, location } = input;
    let englishKeys = keysByPlugin.get(file.pluginId);
    if (!englishKeys) {
      englishKeys = new Set(flattenKeys(english));
      keysByPlugin.set(file.pluginId, englishKeys);
    }
    const currentKeys = new Set(flattenKeys(current));
    const added = [...englishKeys.difference(currentKeys)];
    const removed = [...currentKeys.difference(englishKeys)];

    if (added.length === 0 && removed.length === 0) {
      ui.line(dim(`  ok       ${location}`));
      continue;
    }

    writeFileSync(
      file.path,
      `${JSON.stringify(reconcileTree(english, current), null, 2)}\n`,
    );
    changed += 1;
    addedTotal += added.length;
    removedTotal += removed.length;

    ui.line(
      `${green(`  updated  ${location}`)}  ${dim(`+${added.length} -${removed.length}`)}`,
    );
    const listedAdded = added.slice(0, MAX_LISTED_KEYS);
    const listedRemoved = removed.slice(
      0,
      MAX_LISTED_KEYS - listedAdded.length,
    );
    for (const key of listedAdded) ui.line(green(`      + ${key}`));
    for (const key of listedRemoved) ui.line(red(`      - ${key}`));
    const hidden =
      added.length + removed.length - listedAdded.length - listedRemoved.length;
    if (hidden > 0) ui.line(dim(`      ... and ${hidden} more`));
  }

  ui.line();

  if (changed === 0) {
    ui.success("Every translation is already in sync.");
    ui.line();

    return EXIT_CODE.ok;
  }

  ui.success(
    `${changed} file(s) updated: +${addedTotal} added, -${removedTotal} removed.`,
  );
  ui.note(
    `Translate the added keys, then run ${colors.command("vitnode i18n check")}.`,
  );
  ui.line();

  return EXIT_CODE.ok;
};
