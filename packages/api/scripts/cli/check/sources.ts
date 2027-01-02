import type { Dirent } from "node:fs";

import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { featureOfPackage } from "../../../src/lib/feature-packages";
import { workspacePackageDirs } from "../plugins/workspace";
import { owningWorkspace } from "../project/roots";
import { toDisplayPath } from "../ui/format";

/** Written by the build or while the app runs, not by a developer. */
const SKIPPED_FOLDERS = new Set([
  "dist",
  "generated",
  "node_modules",
  "uploads",
]);

const BUILD_INPUTS = ["src", "public"];
const FILES = [
  ".env",
  "package.json",
  "vite.config.js",
  "vite.config.mjs",
  "vite.config.mts",
  "vite.config.ts",
];

/** Another version of a package is in the build as well. */
const LOCKFILES = [
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
];

export const modifiedAt = (path: string): null | number =>
  statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? null;

/** A file moved or copied here keeps the time it was written, not its change. */
const isNewer = (path: string, since: number): boolean => {
  const stats = statSync(path, { throwIfNoEntry: false });

  return stats !== undefined && Math.max(stats.mtimeMs, stats.ctimeMs) > since;
};

const findNewer = (folder: string, since: number): null | string => {
  let entries: Dirent[];
  try {
    entries = readdirSync(folder, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_FOLDERS.has(entry.name)) continue;
      const found = findNewer(path, since);
      if (found !== null) return found;
    } else if (
      !/\.gen\.(?:d\.)?ts$|^README\.md$/.test(entry.name) &&
      isNewer(path, since)
    ) {
      return path;
    }
  }

  return null;
};

/**
 * The first source file changed after `since`, relative to the app, or `null`.
 * In a workspace the other packages count too: the app is built from them.
 */
export const changedSource = (
  root: string,
  since: number,
  { migrations = false }: { migrations?: boolean } = {},
): null | string => {
  const workspace = owningWorkspace(root);
  const packages =
    workspace === null
      ? [root]
      : [root, ...workspacePackageDirs(workspace).filter(dir => dir !== root)];

  const lockfile = LOCKFILES.map(file => join(workspace ?? root, file)).find(
    file => isNewer(file, since),
  );
  if (lockfile !== undefined) return toDisplayPath(relative(root, lockfile));

  for (const dir of packages) {
    const inputs = migrations ? [...BUILD_INPUTS, "migrations"] : BUILD_INPUTS;
    // A feature has its sources beside its package.json.
    const folders = featureOfPackage(dir) === null ? inputs : ["."];
    const found =
      FILES.map(file => join(dir, file)).find(
        file => existsSync(file) && isNewer(file, since),
      ) ??
      folders
        .map(folder => findNewer(join(dir, folder), since))
        .find(file => file !== null);
    if (found !== undefined) return toDisplayPath(relative(root, found));
  }

  return null;
};
