import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";

import {
  findWorkspaceRoot,
  workspaceGlobs,
  workspacePackageDirs,
} from "../plugins/workspace";
import { findPackageRoot } from "./packages";

/** The paths of every package a workspace holds, its own folder first. */
const members = (workspaceRoot: string): string[] => [
  workspaceRoot,
  ...workspacePackageDirs(workspaceRoot),
];

/**
 * The workspace `packageRoot` belongs to, or `null`.
 *
 * A folder above that happens to declare a workspace is not enough: an app
 * checked out inside another repository is its own project unless that
 * workspace's globs name it. A `pnpm-workspace.yaml` that only holds settings
 * declares no workspace either.
 */
export const owningWorkspace = (packageRoot: string): null | string => {
  let from = packageRoot;
  for (;;) {
    const workspaceRoot = findWorkspaceRoot(from);
    if (workspaceRoot === null) return null;
    if (
      workspaceGlobs(workspaceRoot).length > 0 &&
      members(workspaceRoot).includes(resolve(packageRoot))
    ) {
      return workspaceRoot;
    }
    const parent = dirname(workspaceRoot);
    if (parent === workspaceRoot) return null;
    from = parent;
  }
};

/** The folder project paths are relative to: the workspace root, else the package. */
export const findProjectRoot = (cwd: string): null | string => {
  const packageRoot = findPackageRoot(cwd);

  return packageRoot === null
    ? null
    : (owningWorkspace(packageRoot) ?? packageRoot);
};

/**
 * {@link findProjectRoot} (else `cwd`), also as its real path when linked.
 * Never throws: it runs while a result is written, so a workspace that cannot
 * be read must not replace the error being reported.
 */
export const projectRoots = (cwd: string): string[] => {
  let root = resolve(cwd);
  try {
    root = findProjectRoot(cwd) ?? root;
  } catch {
    // The working directory still hides its own paths.
  }

  let real = root;
  try {
    real = realpathSync(root);
  } catch {
    // A folder that is gone has no real path to hide.
  }

  return [...new Set([root, real])];
};
