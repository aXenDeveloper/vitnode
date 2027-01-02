import { copyFile } from "node:fs/promises";
import { join } from "node:path";

import type { RunResult } from "./run-node.js";

import { findPackage } from "./installed-package.js";
import { runNode } from "./run-node.js";

/** Where `vitnode setup` looks when it gets no file name. */
export const SETUP_FILE = "site.yaml";

/** Copies the `--setup` file into the app and runs `vitnode setup` on it. */
export const fillSite = async ({
  cwd,
  file,
  root,
}: {
  /** The package that owns the database. */
  cwd: string;
  /** Absolute path of the file. */
  file: string;
  /** The project root; packages are not looked up above it. */
  root: string;
}): Promise<RunResult> => {
  const target = join(cwd, SETUP_FILE);
  if (file !== target) await copyFile(file, target);

  const api = findPackage("@vitnode/api", cwd, root);
  if (api === null) {
    return { ok: false, output: "@vitnode/api is not installed." };
  }

  return await runNode([join(api, "cli.mjs"), "setup"], cwd);
};
