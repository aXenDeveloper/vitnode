import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  featureOfPackage,
  findFeaturePackages,
} from "../../../src/lib/feature-packages";
import { owningWorkspace } from "../project/roots";

const SERVER_FILE = "server.ts";

/** The folders of `dir` that declare a feature, by name. */
export const foldersWithFeature = (dir: string): [string, string][] =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter(name => !name.startsWith("."))
        .map((name): [string, string] => [name, join(dir, name)])
        .filter(([, folder]) => existsSync(join(folder, SERVER_FILE)))
    : [];

/**
 * Where the code of each feature of an app is, by the feature's name: in
 * `src/features`, or in a package the app depends on.
 */
export const featureFolders = (root: string): Map<string, string> =>
  new Map([
    ...foldersWithFeature(join(root, "src", "features")),
    ...findFeaturePackages(root)
      .filter(({ dir }) => existsSync(join(dir, SERVER_FILE)))
      .map(({ dir, name }): [string, string] => [name, dir]),
  ]);

/** The folders a `plugins` folder can be in: of the app, and of its workspace. */
export const pluginParents = (root: string): string[] => [
  ...new Set([owningWorkspace(root) ?? root, root]),
];

/** A folder of `plugins` with a feature, whether it is a package yet or not. */
export interface PluginFolder {
  dir: string;
  isPackage: boolean;
  /** Its folder as messages name it: `plugins/shop`. */
  label: string;
  name: string;
  parent: string;
}

/** The features in `plugins`. Another package with a `server.ts` is none. */
export const pluginFolders = (root: string): PluginFolder[] =>
  pluginParents(root).flatMap(parent =>
    foldersWithFeature(join(parent, "plugins"))
      .map(([name, dir]) => ({
        dir,
        isPackage: existsSync(join(dir, "package.json")),
        label: `plugins/${name}`,
        name,
        parent,
      }))
      .filter(({ dir, isPackage }) => !isPackage || featureOfPackage(dir)),
  );
