import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

/** The nearest folder at or above `startPath` with a `turbo.json`, if any. */
export const findMonorepoRoot = (startPath: string): null | string => {
  let currentPath = startPath;
  while (currentPath !== resolve(currentPath, "..")) {
    if (existsSync(join(currentPath, "turbo.json"))) return currentPath;
    currentPath = resolve(currentPath, "..");
  }

  return null;
};
