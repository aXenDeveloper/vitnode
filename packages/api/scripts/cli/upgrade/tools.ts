import { accessSync, constants, existsSync, realpathSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";

import type { Env } from "../context";
import type { PackageManager } from "../project/package-manager";

import { ConfigError } from "../errors";

export interface Executable {
  args: string[];
  command: string;
}

const isRunnable = (file: string): boolean => {
  try {
    accessSync(file, constants.X_OK);

    return true;
  } catch {
    return false;
  }
};

/** The absolute path of a program on `PATH`, without asking a shell. */
export const findOnPath = (
  name: string,
  env: Env,
  platform: NodeJS.Platform,
): null | string => {
  const path = env.PATH ?? env.Path ?? "";
  const file = platform === "win32" ? `${name}.exe` : name;
  for (const dir of path.split(delimiter)) {
    const candidate = join(dir, file);
    if (dir !== "" && existsSync(candidate) && isRunnable(candidate)) {
      return candidate;
    }
  }

  return null;
};

/**
 * How to start a package manager without a shell.
 *
 * Windows installs npm and pnpm as `.cmd` files, which only a shell can start.
 * There npm's own script next to Node.js runs instead, or whichever script
 * started this CLI.
 */
export const packageManagerExecutable = (
  manager: PackageManager,
  env: Env,
  platform: NodeJS.Platform,
): Executable => {
  const found = findOnPath(manager, env, platform);
  if (found !== null) return { args: [], command: found };

  const running = env.npm_execpath;
  const isRunning = env.npm_config_user_agent?.startsWith(`${manager}/`);
  const npm = join(
    dirname(realpathSync(process.execPath)),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );
  const script =
    isRunning === true && running !== undefined && existsSync(running)
      ? running
      : manager === "npm" && existsSync(npm)
        ? npm
        : null;
  if (script !== null) {
    return /\.[cm]?js$/.test(script)
      ? { args: [script], command: process.execPath }
      : { args: [], command: script };
  }

  throw new ConfigError(`${manager} can't be found.`, {
    code: "upgrade.package_manager_missing",
    hint: `Install ${manager}, or run this command through ${manager} itself.`,
  });
};

/**
 * Arguments that install and may update the lockfile. pnpm refuses to in CI
 * unless it's told.
 */
export const installArguments = (manager: PackageManager): string[] =>
  manager === "pnpm" ? ["install", "--no-frozen-lockfile"] : ["install"];

/** What restores `node_modules` from the lockfile, for messages. */
export const restoreCommand = (manager: PackageManager): string =>
  manager === "npm" ? "npm ci" : `${manager} install --frozen-lockfile`;
