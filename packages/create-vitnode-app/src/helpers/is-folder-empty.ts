import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import colors from "picocolors";

/**
 * Whether a project can be created in `root`. Dotfiles are fine - `.git`,
 * `.claude` or an `.npmrc` are often there before the project is - and the
 * setup never replaces an `.env` it finds.
 */
export function isFolderEmpty(
  root: string,
  name: string,
  /** Files of the caller that may be there, relative to `root`. */
  expected: readonly string[] = [],
): boolean {
  const validFiles = new Set([
    "LICENSE",
    "Thumbs.db",
    "docs",
    "mkdocs.yml",
    "npm-debug.log",
    "yarn-debug.log",
    "yarn-error.log",
    "yarnrc.yml",
    ...expected,
  ]);

  const conflicts = readdirSync(root).filter(
    file =>
      !(file.startsWith(".") || validFiles.has(file) || file.endsWith(".iml")),
  );

  if (conflicts.length > 0) {
    console.log(
      `The directory ${colors.green(name)} contains files that could conflict:\n`,
    );
    for (const file of conflicts) {
      try {
        const stats = lstatSync(join(root, file));
        if (stats.isDirectory()) {
          console.log(`${colors.blue(file)}/`);
        } else {
          console.log(file);
        }
      } catch {
        console.log(file);
      }
    }

    console.log(
      "\nUse another directory name, or remove the files listed above.\n",
    );

    return false;
  }

  return true;
}
