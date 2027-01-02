import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { FEATURES_PLUGIN_ID } from "../features/plugin-id";
import { API_PACKAGE, CORE_PLUGIN_ID } from "../framework/plugin-routes/core";
import { CONFIG } from "./config";
import { findMonorepoRoot } from "./find-monorepo-root";

export interface PackageJSON {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  exports?: Record<string, Record<string, string>>;
  name: string;
  overrides?: Record<string, string>;
  packageManager?: string;
  pnpm?: Record<string, Record<string, string>>;
  private: boolean;
  scripts?: Record<string, string>;
  version: string;
  workspaces?: string[];
}

export const checkPluginId = (pluginName: string): null | PackageJSON => {
  if (!CONFIG.node_development || pluginName === FEATURES_PLUGIN_ID)
    return null;

  // The built-in plugin is shipped by `@vitnode/api`, the package every API host installs.
  const packageName = pluginName === CORE_PLUGIN_ID ? API_PACKAGE : pluginName;
  const cwd = process.cwd();
  const path = [cwd, findMonorepoRoot(cwd)]
    .filter(root => root !== null)
    .map(root => join(root, "node_modules", packageName, "package.json"))
    .find(file => existsSync(file));

  if (!path) {
    throw new Error(
      `Couldn’t find package.json for the plugin "${pluginName}". Use the plugin name from its package.json.`,
    );
  }

  const content: PackageJSON = JSON.parse(readFileSync(path, "utf-8"));
  if (content.name !== packageName) {
    throw new Error(
      `The plugin name in package.json (${content.name}) doesn’t match the requested plugin name (${pluginName}). Use the same name in both places.`,
    );
  }

  return content;
};
