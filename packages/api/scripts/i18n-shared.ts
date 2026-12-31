import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { Prompter } from "./cli/ui/prompts.js";
import type { Ui } from "./cli/ui/ui.js";

import {
  API_PACKAGE,
  CORE_PLUGIN_ID,
} from "../src/framework/plugin-routes/core.js";
import { deepMerge } from "../src/lib/i18n/deep-merge.js";
import { ConfigError, UserError } from "./cli/errors.js";
import { generateAppRegistries } from "./cli/plugins/registries.js";
import { getConfig } from "./get-config.js";
import { findPackagePath, findRepoRoot } from "./shared/file-utils.js";

export { CORE_PLUGIN_ID };

export interface AppScope {
  api: boolean;
  web: boolean;
}

export const appScope = ({ api, web }: AppScope): AppScope =>
  web || api ? { api, web } : { api: true, web: true };

/** Keep the local scope even when update-ai borrows a sibling app's models. */
export const loadI18nConfig = async (baseDir: string) => {
  // The app's API and server configs import registries that are gitignored, so
  // a fresh clone does not have them yet.
  await generateAppRegistries(baseDir);
  const [webConfig, apiConfig] = await Promise.all([
    getConfig({ baseDir, optional: true }),
    getConfig({ baseDir, optional: true, type: "api.config" }),
  ]);
  const config = webConfig ?? apiConfig;
  if (!config) throw noConfigError();
  const scope = appScope({ api: apiConfig !== null, web: webConfig !== null });
  return {
    apiConfig,
    config,
    scope,
    defaultLocale: config.i18n?.defaultLocale ?? "en",
    // Include plugins registered on only one side, with core first.
    packageIds: () => [
      ...new Set([
        CORE_PLUGIN_ID,
        ...[webConfig, apiConfig].flatMap(loaded =>
          ((loaded?.plugins ?? []) as readonly { pluginId: string }[]).map(
            plugin => plugin.pluginId,
          ),
        ),
      ]),
    ],
  };
};

/** Where an app keeps the message overrides its server config registers. */
export const APP_MESSAGES_FILE = join("src", "locales", "app.ts");

export const i18nRoot = (appDir: string) => {
  try {
    return findRepoRoot(appDir);
  } catch {
    return appDir;
  }
};

/**
 * The folders with a package's locale files for the trees this app's scope
 * covers - the frontend `src/locales`, the server `src/locales/api`, or both.
 *
 * Core's namespace is the one split across two packages: its frontend tree
 * ships in `@vitnode/core` and its server tree in `@vitnode/api`, both under
 * `src/locales`. An API-only app installs only the latter.
 */
export const packageLocaleRoots = (
  pluginId: string,
  { repoRoot, scope }: { repoRoot: string; scope: AppScope },
): string[] => {
  const files: string[] = [];

  if (pluginId === CORE_PLUGIN_ID) {
    const corePath = scope.web ? findPackagePath(pluginId, repoRoot) : null;
    const apiPath = scope.api ? findPackagePath(API_PACKAGE, repoRoot) : null;
    if (corePath) files.push(join(corePath, "src", "locales"));
    if (apiPath) files.push(join(apiPath, "src", "locales"));

    return files;
  }

  const packagePath = findPackagePath(pluginId, repoRoot);
  if (!packagePath) return [];

  const base = join(packagePath, "src", "locales");
  if (scope.web) files.push(base);
  if (scope.api) files.push(join(base, "api"));

  return files;
};

export const packageLocaleFiles = (
  pluginId: string,
  locale: string,
  options: { repoRoot: string; scope: AppScope },
) =>
  packageLocaleRoots(pluginId, options).map(dir => join(dir, `${locale}.json`));

export const appOwnedIds = (
  appFiles: readonly { pluginId: string }[],
  packageIds: readonly string[],
): string[] => {
  const packages = new Set(packageIds);

  return [...new Set(appFiles.map(file => file.pluginId))]
    .filter(pluginId => !packages.has(pluginId))
    .sort((a, b) => a.localeCompare(b));
};

export const readJsonTree = (filePath: string): Record<string, unknown> => {
  if (!existsSync(filePath)) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf-8"));
  } catch (error) {
    // Reading it as empty would let `i18n update` overwrite every translation
    // in the file with the default language.
    throw new UserError(`Could not parse ${filePath}: ${String(error)}`, {
      cause: error,
    });
  }

  return isPlainObject(parsed) ? parsed : {};
};

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const flattenKeys = (value: unknown, prefix = ""): string[] => {
  const keys: string[] = [];
  const visit = (node: unknown, path: string) => {
    if (!isPlainObject(node)) {
      if (path) keys.push(path);
      return;
    }
    for (const [key, child] of Object.entries(node))
      visit(child, path ? `${path}.${key}` : key);
  };
  visit(value, prefix);
  return keys;
};

/**
 * The merged default-locale tree used to seed a new override file - only the
 * trees the app's scope covers, so an API-only app is seeded with email strings
 * alone rather than the whole admin UI.
 */
export const packageDefaultTree = (
  pluginId: string,
  {
    locale,
    repoRoot,
    scope,
  }: { locale: string; repoRoot: string; scope: AppScope },
): Record<string, unknown> =>
  packageLocaleFiles(pluginId, locale, { repoRoot, scope })
    .map(readJsonTree)
    .reduce<Record<string, unknown>>((acc, tree) => deepMerge(acc, tree), {});

/**
 * The app's own override tree for one package/locale, if it wrote one. Unlike a
 * package - which ships a frontend and a server tree separately - an app keeps
 * a single flat `src/locales/<pluginId>/<locale>.json` per package (the two
 * trees merged into one), so this is a single file, not a scoped pair.
 */
export const appOverrideTree = (
  appDir: string,
  pluginId: string,
  locale: string,
): Record<string, unknown> =>
  readJsonTree(join(appDir, "src", "locales", pluginId, `${locale}.json`));

/**
 * The default-locale tree the tools treat as a package's source of truth.
 *
 * Usually an app's `defaultLocale` is the one the package itself ships (`en`),
 * so this is just the package tree. But an app can declare a default the
 * package does not ship - e.g. `defaultLocale: "pl"` while the package ships
 * only `en`, the app supplying `src/locales/<pkg>/pl.json` itself. There the
 * package tree is empty, so the app's own override is merged in on top: it is
 * what actually renders for the default locale at runtime, and mirrors how
 * `i18n:check` builds its base key set (`keysFor`). Without this, `create` and
 * `update` would find nothing for the default locale and skip the package
 * entirely, even though its effective default tree exists at runtime.
 *
 * Returns `{}` only when neither the package nor the app provides the default
 * locale, so callers can still treat "no source" as a safe skip.
 */
export const effectiveDefaultTree = (
  pluginId: string,
  {
    appDir,
    defaultLocale,
    repoRoot,
    scope,
  }: {
    appDir: string;
    defaultLocale: string;
    repoRoot: string;
    scope: AppScope;
  },
): Record<string, unknown> =>
  deepMerge(
    packageDefaultTree(pluginId, { locale: defaultLocale, repoRoot, scope }),
    appOverrideTree(appDir, pluginId, defaultLocale),
  );

/** What every i18n command runs with: where, how to talk, how to ask. */
export interface I18nContext {
  cwd: string;
  prompter: Prompter;
  ui: Ui;
}

/** The error every i18n command gives when there is no VitNode config here. */
export const noConfigError = () =>
  new ConfigError("No vitnode.config.ts or vitnode.api.config.ts found.", {
    hint: "Run i18n commands in a VitNode app.",
  });

/**
 * Takes a value from the command line when provided, otherwise asks for it.
 *
 * A value given inline is validated once and refused outright; a missing value
 * with nobody to ask is refused with `missingMessage` - a script or CI job
 * never waits on a prompt.
 */
export const resolveField = async ({
  context: { prompter, ui },
  missingMessage,
  provided,
  question,
  validate,
}: {
  context: I18nContext;
  missingMessage: string;
  provided: string | undefined;
  question: string;
  validate: (value: string) => null | string;
}): Promise<string> => {
  if (provided !== undefined) {
    const error = validate(provided);
    if (error) throw new UserError(error);

    return provided;
  }
  if (!ui.interactive) throw new UserError(missingMessage);

  return (
    await prompter.text(question, {
      validate: value => validate(value.trim()) ?? true,
    })
  ).trim();
};

/** Finds the source file that declares the app's i18n config, if any. */
export const findI18nSourceFile = (appDir: string): null | string => {
  const srcRoot = join(appDir, "src");
  const preferred = join(srcRoot, "i18n.ts");
  if (existsSync(preferred)) return preferred;

  const skip = new Set(["build", "dist", "node_modules", "out"]);
  const walk = (dir: string, depth: number): null | string => {
    if (depth > 4 || !existsSync(dir)) return null;

    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || skip.has(entry.name)) continue;
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        const found = walk(full, depth + 1);
        if (found) return found;
      } else if (entry.name.endsWith(".ts")) {
        const content = readFileSync(full, "utf-8");
        if (
          content.includes("defaultLocale") &&
          /locales\s*:\s*\[/.test(content)
        ) {
          return full;
        }
      }
    }

    return null;
  };

  return walk(srcRoot, 0);
};

/** Every `<pluginId>/<locale>.json` the app owns under `src/locales`. */
export const listAppLocaleFiles = (
  appDir: string,
): { locale: string; path: string; pluginId: string }[] => {
  const root = join(appDir, "src", "locales");
  const files: { locale: string; path: string; pluginId: string }[] = [];
  if (!existsSync(root)) return files;

  // Plugin ids are scoped (`@vitnode/core`), so the directory is two levels
  // deep for scoped packages and one for unscoped ones.
  const walk = (dir: string, segments: string[]) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const entryPath = join(dir, entry.name);

      if (entry.isDirectory()) {
        walk(entryPath, [...segments, entry.name]);
      } else if (entry.name.endsWith(".json") && segments.length > 0) {
        files.push({
          locale: entry.name.replace(/\.json$/, ""),
          path: entryPath,
          pluginId: segments.join("/"),
        });
      }
    }
  };

  walk(root, []);

  return files;
};

/** Index of the `]` that closes the array whose `[` sits at `openIndex`. */
export const matchingBracket = (source: string, openIndex: number): number => {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    if (source[i] === "[") depth += 1;
    else if (source[i] === "]") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }

  return -1;
};

export type AppLocaleFile = ReturnType<typeof listAppLocaleFiles>[number];

/** Resolve each source tree once per run and never reconcile against an empty source. */
export const translationFiles = (
  appDir: string,
  defaultLocale: string,
  scope: AppScope,
  ui: Ui,
) => {
  const repoRoot = i18nRoot(appDir);
  const sources = new Map<string, null | Record<string, unknown>>();
  const readOverride = ({ path, pluginId }: AppLocaleFile) => {
    const location = relative(appDir, path);
    let english = sources.get(pluginId);
    if (english === undefined) {
      const tree = effectiveDefaultTree(pluginId, {
        appDir,
        defaultLocale,
        repoRoot,
        scope,
      });
      english = Object.keys(tree).length ? tree : null;
      sources.set(pluginId, english);
    }
    if (!english) {
      ui.line(
        ui.colors.muted(
          `  skipped  ${location} - no "${defaultLocale}" source strings`,
        ),
      );
      return null;
    }
    return { english, location, current: readJsonTree(path) };
  };
  return {
    appFiles: listAppLocaleFiles(appDir).filter(
      file => file.locale !== defaultLocale,
    ),
    readOverride,
  };
};
