import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { RunResult } from "./run-node.js";

import { findPackage } from "./installed-package.js";
import { runNode } from "./run-node.js";

/**
 * Writes `src/generated/`, which the app's API config imports, with the
 * installed `@vitnode/core`'s own generator.
 */
const GENERATE_REGISTRIES = `
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const root = process.cwd();
const entry = createRequire(join(root, "package.json")).resolve("@vitnode/core/framework/cli");
const { frontendCliIntegration } = await import(pathToFileURL(entry).href);
await frontendCliIntegration.generateRegistries(root);
process.exit(0);
`;

/** Writes `src/generated/` of an app with a front end. */
export const generateRegistries = async (webDir: string): Promise<RunResult> =>
  await runNode(["--input-type=module", "--eval", GENERATE_REGISTRIES], webDir);

/**
 * Generates the app's first migration (`migrations/<timestamp>_init`), so a new
 * project starts with its schema in version control. drizzle-kit only diffs the
 * schema here - no database has to be running.
 *
 * It runs drizzle-kit once. `vitnode db generate` runs it three times, first to
 * upgrade older migrations and to ask about renames, and a new project has
 * neither.
 *
 * Runs in `cwd`'s package (the one with `drizzle.config.ts`) after the install.
 * Resolves with the output on failure instead of throwing: `vitnode dev`
 * generates the same migration on its first run.
 */
export const generateInitialMigration = async ({
  cwd,
  root,
}: {
  /** The package that owns the database schema. */
  cwd: string;
  /** The project root; packages are not looked up above it. */
  root: string;
}): Promise<RunResult> => {
  const drizzleKit = findPackage("drizzle-kit", cwd, root);
  if (drizzleKit === null) {
    return { ok: false, output: "drizzle-kit is not installed." };
  }

  if (existsSync(join(cwd, "src", "vitnode.config.ts"))) {
    const registries = await generateRegistries(cwd);
    if (!registries.ok) return registries;
  }

  const { bin } = JSON.parse(
    await readFile(join(drizzleKit, "package.json"), "utf-8"),
  ) as { bin: Record<string, string> | string };

  return await runNode(
    [
      join(
        drizzleKit,
        typeof bin === "string" ? bin : (bin["drizzle-kit"] ?? "bin.js"),
      ),
      "generate",
      "--name",
      "init",
    ],
    cwd,
  );
};
