import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import color from "picocolors";

import { isFolderEmpty } from "./helpers/is-folder-empty.js";
import { isWriteable } from "./helpers/is-writeable.js";
import { validateNpmName } from "./helpers/validate-pkg.js";

export const validationProject = async (projectPath: string) => {
  const root = resolve(projectPath);
  const appName = basename(root);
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

  if (existsSync(root) && !isFolderEmpty(root, appName)) {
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
