import { existsSync, readdirSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { RunResult } from "./run-node.js";

import { findPackage } from "./installed-package.js";
import { runNode } from "./run-node.js";

const FEATURES = join("src", "features");
/** The features to reuse on other sites, each a package of its own. */
const PLUGINS = "plugins";
/**
 * Where each folder is kept aside. Ignored by git, and inside the app: a rename
 * across disks would fail.
 */
const ASIDE: readonly (readonly [folder: string, aside: string])[] = [
  [FEATURES, join(".vitnode", "features")],
  [PLUGINS, join(".vitnode", "plugins")],
];

/**
 * Whether the folder already has the app's own features and no other sources:
 * they can be written before the app is there.
 */
export const hasOnlyFeatures = (root: string): boolean =>
  existsSync(join(root, FEATURES)) &&
  readdirSync(join(root, "src")).every(name => name === "features");

/** Whether the folder has `plugins`, and nothing in it but features. */
export const hasOnlyPluginFeatures = (root: string): boolean => {
  const plugins = join(root, PLUGINS);
  if (!existsSync(plugins)) return false;
  const names = readdirSync(plugins).filter(name => !name.startsWith("."));

  return (
    names.length > 0 &&
    names.every(name => existsSync(join(plugins, name, "server.ts")))
  );
};

/** Whether the app has features of its own, in either place. */
export const hasFeatures = (root: string): boolean =>
  existsSync(join(root, FEATURES)) || hasOnlyPluginFeatures(root);

/** Whether a file, relative to the project, belongs to a feature. */
export const isFeatureFile = (file: string): boolean =>
  /^(?:src\/features|plugins)\//.test(file.replaceAll("\\", "/"));

/**
 * Runs `task` while the app's features are not there. Their starting rows name
 * members by name, so the site needs its accounts before the migration that
 * adds these rows.
 */
export const withoutFeatures = async <Result>(
  root: string,
  task: () => Promise<Result>,
): Promise<Result> => {
  const moves = ASIDE.map(([folder, aside]) => ({
    aside: join(root, aside),
    folder: join(root, folder),
  })).filter(({ folder }) => existsSync(folder));
  for (const { aside, folder } of moves) {
    await mkdir(dirname(aside), { recursive: true });
    await rename(folder, aside);
  }
  try {
    return await task();
  } finally {
    for (const { aside, folder } of moves) await rename(aside, folder);
  }
};

/** Writes and applies the migration of the features. Never rejects. */
export const prepareFeatures = async (root: string): Promise<RunResult> => {
  const api = findPackage("@vitnode/api", root, root);

  return api === null
    ? { ok: false, output: "@vitnode/api is not installed." }
    : await runNode([join(api, "cli.mjs"), "db:prepare"], root);
};
