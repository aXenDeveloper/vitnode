import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

/**
 * The installed `vitnode` CLI script: `@vitnode/api`'s `bin`, looked up from
 * `cwd` to `root`, because npm workspaces hoist it to the workspace root.
 */
const findVitNodeBin = async (
  cwd: string,
  root: string,
): Promise<null | string> => {
  for (let dir = cwd; ; dir = dirname(dir)) {
    const manifest = join(
      dir,
      "node_modules",
      "@vitnode",
      "api",
      "package.json",
    );
    if (existsSync(manifest)) {
      const { bin } = JSON.parse(await readFile(manifest, "utf-8")) as {
        bin?: Record<string, string>;
      };

      return bin?.vitnode === undefined
        ? null
        : join(dirname(manifest), bin.vitnode);
    }
    if (relative(root, dir) === "" || dirname(dir) === dir) {
      return null;
    }
  }
};

/**
 * Generates the app's first migration (`migrations/<timestamp>_init`) with the
 * installed `vitnode db generate`, so a new project starts with its schema in
 * version control. drizzle-kit only diffs the schema here - no database has to
 * be running.
 *
 * Runs `cwd`'s package (the one with `drizzle.config.ts`) after the install.
 * Resolves with the CLI's output on failure instead of throwing: `vitnode dev`
 * generates the same migration on its first run.
 */
export const generateInitialMigration = async ({
  cwd,
  root,
}: {
  /** The package that owns the database schema. */
  cwd: string;
  /** The project root; the CLI is not looked up above it. */
  root: string;
}): Promise<{ ok: false; output: string } | { ok: true }> => {
  const bin = await findVitNodeBin(cwd, root);
  if (bin === null) {
    return { ok: false, output: "@vitnode/api is not installed." };
  }

  return new Promise(resolve => {
    const child = spawn(
      process.execPath,
      [bin, "db", "generate", "--name", "init"],
      {
        cwd,
        env: { ...process.env, NODE_ENV: "development" },
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    let output = "";
    const collect = (data: Buffer) => {
      output += data.toString();
    };

    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("close", code => {
      resolve(code === 0 ? { ok: true } : { ok: false, output });
    });
    child.on("error", error => {
      resolve({ ok: false, output: error.message });
    });
  });
};
