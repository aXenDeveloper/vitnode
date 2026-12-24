import { existsSync } from "node:fs";
import { join } from "node:path";

import { findMonorepoRoot } from "../../src/lib/find-monorepo-root.js";

export function findRepoRoot(startPath: string): string {
  const root = findMonorepoRoot(startPath);
  if (root !== null) return root;
  if (existsSync(join(startPath, "package.json"))) return startPath;

  throw new Error("❌ Could not locate project root");
}

/**
 * Locates an installed package, checking the current project before the
 * monorepo root (where pnpm hoists workspace links).
 */
export function findPackagePath(
  packageName: string,
  repoRoot: string,
): null | string {
  const cwd = process.cwd();
  const candidates = [
    join(cwd, "node_modules", packageName),
    ...(repoRoot === cwd ? [] : [join(repoRoot, "node_modules", packageName)]),
  ];

  return candidates.find(candidate => existsSync(candidate)) ?? null;
}
