import { existsSync } from "node:fs";
import { join, relative } from "node:path";

import type { CreateCliReturn } from "../questions.js";
import type { RunResult } from "./run-node.js";

import { findPackage } from "./installed-package.js";
import { runNode } from "./run-node.js";

/** The picture `vitnode check` leaves in the app. */
const PICTURE = ".vitnode/check/pages.png";

/** The port a single app gets when nobody chose one. */
const DEFAULT_PORT = 3000;

/**
 * Whether the new app can be checked right away: a filled site that runs on
 * this computer, and nobody at a terminal who would rather look around alone.
 */
export const canCheck = ({
  check,
  databaseUrl,
  deploy,
  install,
  isFilled,
  isInteractive,
  mode,
}: Pick<
  CreateCliReturn,
  "check" | "databaseUrl" | "deploy" | "install" | "mode"
> & {
  /** Whether `--setup` wrote the site. */
  isFilled: boolean;
  isInteractive: boolean;
}): boolean =>
  check !== false &&
  !isInteractive &&
  isFilled &&
  install &&
  mode === "singleApp" &&
  deploy !== "cloudflare" &&
  databaseUrl !== undefined;

/** Runs `vitnode check` in the new app. Never rejects. */
export const checkSite = async ({
  cwd,
  port = DEFAULT_PORT,
  root,
}: {
  /** The app's folder. */
  cwd: string;
  port?: number;
  /** The project root; packages are not looked up above it. */
  root: string;
}): Promise<RunResult & { picture?: string }> => {
  const api = findPackage("@vitnode/api", cwd, root);
  if (api === null) {
    return { ok: false, output: "@vitnode/api is not installed." };
  }

  // The port of .env, whatever PORT this shell has.
  const result = await runNode(
    [join(api, "cli.mjs"), "check", "--port", String(port)],
    cwd,
  );
  const file = join(cwd, PICTURE);

  return existsSync(file)
    ? { ...result, picture: relative(root, file).replaceAll("\\", "/") }
    : result;
};
