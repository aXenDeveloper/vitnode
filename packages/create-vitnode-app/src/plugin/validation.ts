import { program } from "commander";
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
  "notifications",
  "register",
  "search",
  "users",
  "vitnode",
]);

export const reservedPluginNameProblem = (name: string): null | string =>
  RESERVED_PLUGIN_NAMES.has(name)
    ? `"${name}" is reserved - VitNode core already serves /${name}. Choose another name.`
    : null;

export const validationProjectForPlugin = async (projectPath: string) => {
  if (!projectPath) {
    console.log(
      "\nSpecify the plugin directory:\n" +
        `  ${color.cyan(program.name())} ${color.green("<plugin-directory>")}\n` +
        "For example:\n" +
        `  ${color.cyan(program.name())} ${color.green("my-vitnode-plugin")}\n\n` +
        `Run ${color.cyan(`${program.name()} --help`)} to see all options.`,
    );
    process.exit(1);
  }

  // Verify we're in a monorepo with turbo.json and package.json
  const cwd = process.cwd();
  const turboJsonPath = join(cwd, "turbo.json");
  const packageJsonPath = join(cwd, "package.json");

  if (!existsSync(turboJsonPath)) {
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
      packageJson.dependencies?.oxlint ??
      packageJson.devDependencies?.oxlint ??
      false
    );
  } catch (error) {
    console.error(
      `${color.red("Error:")} Couldn’t read ${color.cyan("package.json")}.`,
    );
    console.error(error);
    process.exit(1);
  }

  const projectName = basename(resolve(projectPath));
  const validation = validateNpmName({ name: projectName });
  if (!validation.valid) {
    console.error(
      `Couldn’t create a plugin called ${color.red(
        `"${projectName}"`,
      )} because npm doesn’t allow this name:`,
    );

    validation.problems.forEach(p => {
      console.error(`${color.red(color.bold("*"))} ${p}`);
    });
    process.exit(1);
  }

  const reserved = reservedPluginNameProblem(projectName);
  if (reserved !== null) {
    console.error(`${color.red("Error:")} ${reserved}`);
    process.exit(1);
  }

  const pluginsDir = join(cwd, "plugins");
  const pluginPath = join(pluginsDir, projectName);
  const pluginName = basename(pluginPath);

  const folderExists = existsSync(pluginPath);
  if (folderExists && !isFolderEmpty(pluginPath, pluginName)) {
    console.error(
      `The directory ${color.cyan(`plugins/${pluginName}`)} isn’t empty. Use another name, or empty it first.`,
    );
    process.exit(1);
  }

  if (!existsSync(pluginsDir)) {
    await mkdir(pluginsDir, { recursive: true });
  }

  if (!(await isWriteable(pluginsDir))) {
    console.error(
      `The plugins directory isn’t writable. Check the folder permissions and try again.`,
    );
    process.exit(1);
  }

  return { pluginName, pluginPath, oxlint };
};
