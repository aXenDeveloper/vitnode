import { program } from "commander";
import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import color from "picocolors";

import { isFolderEmpty } from "./helpers/is-folder-empty.js";
import { isWriteable } from "./helpers/is-writeable.js";
import { validateNpmName } from "./helpers/validate-pkg.js";

export const validationProject = async (projectPath: string) => {
  if (!projectPath) {
    console.log(
      "\nSpecify the project directory:\n" +
        `  ${color.cyan(program.name())} ${color.green("<project-directory>")}\n` +
        "For example:\n" +
        `  ${color.cyan(program.name())} ${color.green("my-vitnode-app")}\n\n` +
        `Run ${color.cyan(`${program.name()} --help`)} to see all options.`,
    );
    process.exit(1);
  }

  const resolvedProjectPath = resolve(projectPath);
  const projectName = basename(resolvedProjectPath);
  const validation = validateNpmName({ name: projectName });
  if (!validation.valid) {
    console.error(
      `Couldn’t create a project called ${color.red(
        `"${projectName}"`,
      )} because npm doesn’t allow this name:`,
    );

    validation.problems.forEach(p => {
      console.error(`${color.red(color.bold("*"))} ${p}`);
    });
    process.exit(1);
  }

  const root = resolve(resolvedProjectPath);
  const appName = basename(root);
  const folderExists = existsSync(root);
  if (folderExists && !isFolderEmpty(root, appName)) {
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
