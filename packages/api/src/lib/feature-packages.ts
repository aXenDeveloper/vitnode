import type { Dirent } from "node:fs";

import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

/**
 * A package that is a feature of the app that depends on it: one folder with
 * the `server.ts` and `page.tsx` a folder of `src/features` has, which other
 * sites can use too. Its `package.json` says so with `vitnode.feature`.
 */
export interface FeaturePackage {
  /** The real folder, behind the link in `node_modules`. */
  dir: string;
  /** Its folder as messages name it: `plugins/shop`. */
  label: string;
  /** The feature's name, and so the URL of its page. */
  name: string;
  /** What the app imports it by: `vitnode-plugin-shop`. */
  packageName: string;
}

interface Manifest {
  dependencies?: Record<string, string>;
  exports?: unknown;
  name?: string;
  vitnode?: { feature?: unknown };
}

const readManifest = (dir: string): Manifest | null => {
  try {
    return JSON.parse(
      readFileSync(join(dir, "package.json"), "utf8"),
    ) as Manifest | null;
  } catch {
    return null;
  }
};

/** The feature a package's folder is, or `null` for any other package. */
export const featureOfPackage = (dir: string): null | string => {
  const feature = readManifest(dir)?.vitnode?.feature;

  return typeof feature === "string" ? feature : null;
};

const installedAt = (from: string, packageName: string): null | string => {
  for (let directory = resolve(from); ; directory = dirname(directory)) {
    const candidate = join(directory, "node_modules", packageName);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(directory) === directory) return null;
  }
};

const labelOf = (appRoot: string, dir: string, packageName: string): string =>
  dir.split(sep).includes("node_modules")
    ? `node_modules/${packageName}`
    : relative(realpathSync(appRoot), dir)
        .replaceAll(sep, "/")
        // The app of a workspace is beside `plugins`, which needs no `../../`.
        .replace(/^(?:\.\.\/)+/, "");

/**
 * The features an app gets from its dependencies, by name: workspace packages
 * and installed ones alike. Node only.
 */
export const findFeaturePackages = (appRoot: string): FeaturePackage[] =>
  Object.keys(readManifest(appRoot)?.dependencies ?? {})
    .flatMap((packageName): FeaturePackage[] => {
      const installed = installedAt(appRoot, packageName);
      const name = installed === null ? null : featureOfPackage(installed);
      if (installed === null || name === null) return [];
      const dir = realpathSync(installed);

      return [
        { dir, label: labelOf(appRoot, dir, packageName), name, packageName },
      ];
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

/** Whether other code may import `<package>/<entry>`. */
export const exportsEntry = (dir: string, entry: string): boolean => {
  const exports = readManifest(dir)?.exports;

  return (
    typeof exports !== "object" || exports === null || `./${entry}` in exports
  );
};

const SOURCE_FILE = /(?<!\.(?:test|spec))\.[cm]?[jt]sx?$/;
const SPECIFIER =
  /\b(?:from|import|require)\s*\(?\s*(["'])((?:(?!\1)[^\\\n])+)\1/g;
const COMMENT = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

const sourceFilesIn = (dir: string): string[] => {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries.flatMap(entry => {
    if (entry.name.startsWith(".") || entry.name === "node_modules") return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFilesIn(path);

    return SOURCE_FILE.test(entry.name) ? [path] : [];
  });
};

/** What the sources of a package import, with the file, relative to it. */
export const packageImports = (
  dir: string,
): { file: string; specifier: string }[] =>
  sourceFilesIn(dir).flatMap(path =>
    [
      ...readFileSync(path, "utf8").replaceAll(COMMENT, "").matchAll(SPECIFIER),
    ].map(([, , specifier]) => ({
      file: relative(dir, path).replaceAll(sep, "/"),
      specifier,
    })),
  );

/**
 * The first import that leaves the package for the app around it: `@/…`, or a
 * relative path to a folder above. It would be missing on every other site.
 */
export const importOutsidePackage = (
  dir: string,
): undefined | { file: string; specifier: string } =>
  packageImports(dir).find(({ file, specifier }) => {
    if (specifier.startsWith("@/")) return true;
    if (!/^\.\.?(?:\/|$)/.test(specifier)) return false;
    const target = relative(dir, resolve(dir, dirname(file), specifier));

    return target.split(sep)[0] === "..";
  });
