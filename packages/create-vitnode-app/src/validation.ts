import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import color from "picocolors";

import {
  hasOnlyFeatures,
  hasOnlyPluginFeatures,
} from "./helpers/app-features.js";
import { isFolderEmpty } from "./helpers/is-folder-empty.js";
import { isWriteable } from "./helpers/is-writeable.js";
import { validateNpmName } from "./helpers/validate-pkg.js";

/** A name npm allows, made from a folder name: `My Forum` → `my-forum`. */
const packageNameOf = (folder: string): string =>
  folder
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "") || "vitnode-app";

/**
 * What of the site may be in the project folder before the app is: the
 * `--setup` file, and the app's own features in `src/features` and `plugins`.
 */
export const expectedIn = (root: string, setupFile?: string): string[] => [
  ...(setupFile !== undefined && dirname(setupFile) === root
    ? [basename(setupFile)]
    : []),
  ...(hasOnlyFeatures(root) ? ["src"] : []),
  ...(hasOnlyPluginFeatures(root) ? ["plugins"] : []),
];

export const validationProject = async (
  projectPath: string,
  interactive = true,
  /** Absolute path of the `--setup` file, which may already be in the folder. */
  setupFile?: string,
) => {
  const root = resolve(projectPath);
  const folder = basename(root);
  // The folder is already there, or nobody can pick another name.
  const appName =
    !interactive || root === process.cwd() ? packageNameOf(folder) : folder;
  const validation = validateNpmName({ name: appName });
  if (!validation.valid) {
    console.error(
      `Couldn’t create a project called ${color.red(
        `"${appName}"`,
      )} because npm doesn’t allow this name:`,
    );

    validation.problems.forEach(p => {
      console.error(`${color.red(color.bold("*"))} ${p}`);
    });
    process.exit(1);
  }

  if (
    existsSync(root) &&
    !isFolderEmpty(root, appName, expectedIn(root, setupFile))
  ) {
    console.error(
      "This directory isn’t empty. Use another name, or empty it first.",
    );
    process.exit(1);
  }

  if (!(await isWriteable(dirname(root)))) {
    console.error(
      "The application path isn’t writable. Check the folder permissions and try again.",
    );
    process.exit(1);
  }

  return { appName, root };
};
