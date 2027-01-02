import { existsSync } from "node:fs";
import { join } from "node:path";

import { isPluginPackage } from "../plugins/discover";
import { findWorkspaceRoot, workspacePackageDirs } from "../plugins/workspace";
import {
  findPackageDir,
  findPackageRoot,
  readPackageJson,
} from "../project/packages";

// Restrict both dependency lookups and terminal output to package names.
const packageName = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;

/**
 * Look for existing code without evaluating app configs or importing plugins.
 * A local package or an installed dependency need not be registered in the app.
 */
export const featurePlugins = (cwd: string): string[] => {
  const workspace = findWorkspaceRoot(cwd);
  const roots = new Set(
    workspace === null ? [] : workspacePackageDirs(workspace),
  );
  const current = findPackageRoot(cwd);
  if (current !== null) roots.add(current);

  const plugins = new Set<string>();
  const seen = new Set<string>();
  const inspect = (dir: string) => {
    if (seen.has(dir)) return;
    seen.add(dir);
    if (!isPluginPackage(dir)) return;
    const id = readPackageJson(dir)?.name;
    if (typeof id === "string" && packageName.test(id)) plugins.add(id);
  };

  for (const root of roots) {
    inspect(root);
    if (
      root !== current &&
      !existsSync(join(root, "src/vitnode.config.ts")) &&
      !existsSync(join(root, "src/vitnode.api.config.ts"))
    ) {
      continue;
    }

    const manifest = readPackageJson(root);
    const dependencies = {
      ...manifest?.dependencies,
      ...manifest?.devDependencies,
    };
    for (const name of Object.keys(dependencies)) {
      if (!packageName.test(name)) continue;
      const dir = findPackageDir(root, name);
      if (dir !== null) inspect(dir);
    }
  }

  return [...plugins].sort();
};
