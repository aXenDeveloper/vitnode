import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import color from "picocolors";

import type { PackageJSON } from "../helpers/packages-json.js";

import { isFolderEmpty } from "../helpers/is-folder-empty.js";
import { isWriteable } from "../helpers/is-writeable.js";
import { validateNpmName } from "../helpers/validate-pkg.js";

/**
 * Names a plugin cannot take: its first page is served at `/<name>`, and
 * these are core's own top-level routes (or route areas). A plugin named
 * `admin` would fail its first build with a route collision; refusing it here
 * says so before any file is written.
 */
export const RESERVED_PLUGIN_NAMES: ReadonlySet<string> = new Set([
  "admin",
  "api",
  "core",
  "discover",
  "files",
  "login",
  "modcp",
  "notifications",
  "privacy",
  "register",
  "search",
  "settings",
  "terms",
  "users",
  "vitnode",
]);

export const reservedPluginNameProblem = (name: string): null | string =>
  RESERVED_PLUGIN_NAMES.has(name)
    ? `"${name}" is reserved - VitNode core already serves /${name}. Choose another name.`
    : null;

export const validationProjectForPlugin = async (projectPath: string) => {
  const cwd = process.cwd();
  const packageJsonPath = join(cwd, "package.json");

  if (!existsSync(join(cwd, "turbo.json"))) {
    console.error(
      `${color.red("Error:")} Couldn’t find ${color.cyan("turbo.json")} in the current directory.`,
    );
    console.error(`You can create plugins only inside a VitNode monorepo.`);
    console.error(
      `\nRun this command from the root of your VitNode monorepo project.`,
    );
    process.exit(1);
  }

  if (!existsSync(packageJsonPath)) {
    console.error(
      `${color.red("Error:")} Couldn’t find ${color.cyan("package.json")} in the current directory.`,
    );
    console.error(
      `\nRun this command from the root of your VitNode monorepo project.`,
    );
    process.exit(1);
  }

  let oxlint = false;

  try {
    const packageJson: PackageJSON = JSON.parse(
      await readFile(packageJsonPath, "utf-8"),
    );

    if (!packageJson.packageManager) {
      console.error(
        `${color.red("Error:")} The ${color.cyan("packageManager")} field is missing in ${color.cyan("package.json")}.`,
      );
      console.error(
        `\nAdd a ${color.cyan('"packageManager"')} field to your ${color.cyan("package.json")} file.`,
      );
      console.error(
        `Example: ${color.green('"packageManager": "pnpm@10.18.3"')}`,
      );
      process.exit(1);
    }

    oxlint = !!(
      packageJson.dependencies?.oxlint ?? packageJson.devDependencies?.oxlint
    );
  } catch (error) {
    console.error(
      `${color.red("Error:")} Couldn’t read ${color.cyan("package.json")}.`,
    );
    console.error(error);
    process.exit(1);
  }

  const pluginName = basename(resolve(projectPath));
  const validation = validateNpmName({ name: pluginName });
  if (!validation.valid) {
    console.error(
      `Couldn’t create a plugin called ${color.red(
        `"${pluginName}"`,
      )} because npm doesn’t allow this name:`,
    );

    validation.problems.forEach(p => {
      console.error(`${color.red(color.bold("*"))} ${p}`);
    });
    process.exit(1);
  }

  const reserved = reservedPluginNameProblem(pluginName);
  if (reserved !== null) {
    console.error(`${color.red("Error:")} ${reserved}`);
    process.exit(1);
  }

  const pluginsDir = join(cwd, "plugins");
  const pluginPath = join(pluginsDir, pluginName);

  if (existsSync(pluginPath) && !isFolderEmpty(pluginPath, pluginName)) {
    console.error(
      `The directory ${color.cyan(`plugins/${pluginName}`)} isn’t empty. Use another name, or empty it first.`,
    );
    process.exit(1);
  }

  await mkdir(pluginsDir, { recursive: true });

  if (!(await isWriteable(pluginsDir))) {
    console.error(
      `The plugins directory isn’t writable. Check the folder permissions and try again.`,
    );
    process.exit(1);
  }

  return { pluginName, pluginPath, oxlint };
};
