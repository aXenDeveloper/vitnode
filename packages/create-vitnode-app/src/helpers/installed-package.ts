import { existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";

/**
 * An installed package's folder, looked up from `cwd` to `root`, because npm
 * workspaces hoist it to the workspace root.
 */
export const findPackage = (
  name: string,
  cwd: string,
  root: string,
): null | string => {
  for (let dir = cwd; ; dir = dirname(dir)) {
    const folder = join(dir, "node_modules", ...name.split("/"));
    if (existsSync(join(folder, "package.json"))) return folder;
    if (relative(root, dir) === "" || dirname(dir) === dir) return null;
  }
};
