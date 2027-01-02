import { existsSync, lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";

import type { CommandContext, Env } from "../context";
import type { PackageManager } from "../project/package-manager";
import type { PackageJson } from "../project/packages";
import type { ProcessResult } from "../project/processes";
import type { PluginFolder } from "./folders";

import { ConfigError } from "../errors";
import { workspacePackageDirs } from "../plugins/workspace";
import {
  declaredPackageManager,
  detectPackageManager,
} from "../project/package-manager";
import {
  findPackageDir,
  findPackageRoot,
  readPackageJson,
} from "../project/packages";
import { runProcess } from "../project/processes";
import { owningWorkspace } from "../project/roots";
import { stripAnsi } from "../ui/colors";
import { pluginFolders } from "./folders";
import {
  addToWorkspace,
  PACKAGE_PREFIX,
  sortedByName,
  writeManifest,
  writePackage,
} from "./package-files";

const ERROR_LINES = 15;

export type Install = (options: {
  cwd: string;
  env: Env;
  packageManager: PackageManager;
}) => Promise<ProcessResult>;

const INSTALL_ARGS: Record<PackageManager, readonly string[]> = {
  bun: ["install"],
  npm: ["install", "--no-audit", "--no-fund"],
  // `CI` keeps it from asking, and from updating the lockfile.
  pnpm: ["install", "--no-frozen-lockfile"],
  yarn: ["install"],
};

const installPackages: Install = async ({ cwd, env, packageManager }) => {
  const args = INSTALL_ARGS[packageManager];

  return runProcess({
    // Apart from Bun they are `.cmd` files on Windows, which need its shell.
    ...(process.platform === "win32"
      ? { args: ["/c", packageManager, ...args], command: "cmd.exe" }
      : { args, command: packageManager }),
    capture: true,
    cwd,
    env: {
      ...env,
      ...(packageManager === "pnpm" ? { CI: "true" } : {}),
      // In production an install drops what builds the app.
      NODE_ENV: "development",
      YARN_ENABLE_IMMUTABLE_INSTALLS: "false",
    },
  });
};

const hasFile = (dir: string, file: string): boolean =>
  existsSync(join(dir, "src", file));

/** Whether an app can have features: one that serves its pages and its API. */
const servesFeatures = (dir: string): boolean =>
  hasFile(dir, "vitnode.config.ts") && hasFile(dir, "vitnode.api.config.ts");

const isLinked = (root: string, packageName: string, dir: string): boolean =>
  findPackageDir(root, packageName) === realpathSync(dir);

/** The features of `plugins` that were deleted, and which the app still lists. */
const deletedPackages = (
  root: string,
  app: PackageJson,
  folders: readonly PluginFolder[],
): string[] => {
  const present = new Set(
    folders.map(({ dir }) => readPackageJson(dir)?.name ?? ""),
  );

  return Object.entries(app.dependencies ?? {})
    .filter(
      ([name, range]) =>
        name.startsWith(PACKAGE_PREFIX) &&
        ["*", "workspace:*"].includes(range) &&
        !present.has(name),
    )
    .map(([name]) => name)
    .filter(name => {
      const link = join(root, "node_modules", name);

      return (
        lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink() === true &&
        !existsSync(link)
      );
    });
};

/**
 * Makes every feature in `plugins` a package that the app depends on: writes
 * its `package.json`, adds it to the workspace and to the app's dependencies,
 * and installs it. Does nothing once that is done, and resolves with whether it
 * did something.
 *
 * @throws When no app here can serve the feature, and when the install fails.
 */
export const prepareFeaturePackages = async (
  { cwd, env, ui }: Pick<CommandContext, "cwd" | "env" | "ui">,
  { install = installPackages }: { install?: Install } = {},
): Promise<boolean> => {
  const root = findPackageRoot(cwd);
  if (root === null) return false;
  const isApi = hasFile(root, "vitnode.api.config.ts");
  if (!isApi && !hasFile(root, "vitnode.config.ts")) return false;

  const workspace = owningWorkspace(root) ?? root;
  const folders = pluginFolders(root);
  const others = workspacePackageDirs(workspace).filter(dir => dir !== root);
  /** In a workspace, a package can be for another of its apps. */
  const isForOther = ({ dir }: PluginFolder): boolean => {
    const { name = "" } = readPackageJson(dir) ?? {};
    const lists = (app: string) =>
      name in (readPackageJson(app)?.dependencies ?? {});

    return !lists(root) && others.some(lists);
  };
  const own = folders.filter(folder => !isForOther(folder));
  if (own.length > 0 && !servesFeatures(root)) {
    if (others.some(servesFeatures)) return false;
    const [{ label, name }] = own;
    throw new ConfigError(
      `${label}: ${isApi ? "the pages of this API are in another app, and a feature needs one app with both" : "this app doesn't serve its own API (no src/vitnode.api.config.ts), so nothing would run the feature's server.ts"}. Make it a plugin with its own API instead: bun create vitnode-app --plugin ${name}.`,
    );
  }

  const packageManager =
    declaredPackageManager(workspace) ??
    detectPackageManager(workspace, env) ??
    "npm";
  const app = readPackageJson(root) ?? {};
  const deleted = deletedPackages(root, app, folders);
  const done: string[] = [];
  let needsInstall = deleted.length > 0;
  const added: string[] = [];
  for (const folder of own) {
    const isChanged = writePackage(root, app, folder);
    const packageName = readPackageJson(folder.dir)?.name;
    if (packageName === undefined) {
      throw new ConfigError(`${folder.label}/package.json needs a "name".`);
    }
    if (!(packageName in (app.dependencies ?? {}))) {
      added.push(packageName);
      done.push(
        `${folder.isPackage ? `Added ${folder.label}` : `Made ${folder.label} a package`} (${packageName})`,
      );
    } else if (isChanged) {
      done.push(`Updated ${folder.label}/package.json`);
    }
    needsInstall ||=
      isChanged ||
      added.includes(packageName) ||
      !isLinked(root, packageName, folder.dir);
  }
  if (!needsInstall) return false;

  if (added.length + deleted.length > 0) {
    const dependencies = Object.fromEntries(
      Object.entries(app.dependencies ?? {}).filter(
        ([name]) => !deleted.includes(name),
      ),
    );
    writeManifest(root, {
      ...app,
      dependencies: sortedByName({
        ...dependencies,
        ...Object.fromEntries(
          added.map(name => [
            name,
            // npm and Yarn 1 know no `workspace:`, and take the folder for this.
            ["npm", "yarn"].includes(packageManager) ? "*" : "workspace:*",
          ]),
        ),
      }),
    });
  }
  // After the app's own package.json, which can be the workspace's as well.
  for (const parent of new Set(own.map(folder => folder.parent))) {
    addToWorkspace(workspace, parent, packageManager);
  }
  done.push(...deleted.map(name => `Removed ${name}, its folder is gone`));

  const task = ui.task("Installing the plugins");
  const { code, output } = await install({
    cwd: workspace,
    env,
    packageManager,
  }).catch((error: unknown) => {
    task.skip();
    throw error;
  });
  const isInstalled = own.every(({ dir }) =>
    isLinked(root, readPackageJson(dir)?.name ?? "", dir),
  );
  if (code !== 0 || !isInstalled) {
    task.skip();
    throw new ConfigError(
      `${packageManager} install failed for ${own.map(folder => folder.label).join(", ")}.`,
      {
        code: "feature.install_failed",
        details: stripAnsi(output)
          .split(/\r?\n/)
          .filter(line => line.trim() !== "")
          .slice(-ERROR_LINES),
        hint: "Fix what it says, then run the command again.",
      },
    );
  }
  if (done.length > 0) task.succeed(done.join(". "));
  else task.skip();

  return true;
};
