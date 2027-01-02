import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";

import { commandsFor } from "./package-manager-commands.js";

type Options = Pick<
  CreateCliReturn,
  "deploy" | "mode" | "monorepo" | "packageManager"
>;

/** A single app has one server to start; a Worker is not started from a shell. */
export const hasStartScript = ({
  deploy,
  mode,
}: Pick<CreateCliReturn, "deploy" | "mode">): boolean =>
  mode === "singleApp" && deploy !== "cloudflare";

/**
 * `start.sh`: from a fresh shell to the running production server.
 *
 * In a workspace Turborepo already skips a build whose inputs did not change.
 * Outside one, the build is compared with the files it was made from. `.env` is
 * one of them, because the public URL is compiled into the browser code.
 */
export const startScript = ({ monorepo, packageManager }: Options): string => {
  const { run } = commandsFor(packageManager);
  // The build's size report would bury the address the server prints.
  const build = `{ echo Building...; log=$(${run} build 2>&1) || { echo "$log"; exit 1; }; }`;

  return [
    "#!/bin/sh",
    "# Builds when sources changed, applies pending migrations and serves the app.",
    "# Settings come from .env. PORT, DATABASE_URL and others set in the shell win.",
    "set -e",
    'cd "$(dirname "$0")"',
    // npm puts a workspace's commands in the root, bun and pnpm in the app.
    `export PATH="${monorepo ? "$PWD/apps/web/node_modules/.bin:" : ""}$PWD/node_modules/.bin:$PATH"`,
    '[ -z "$DATABASE_URL" ] || export POSTGRES_URL="${POSTGRES_URL:-$DATABASE_URL}"',
    `[ -d node_modules ] || ${packageManager} install`,
    // Uploads and generated files change while the app runs, not its sources.
    ...(monorepo
      ? [build, "cd apps/web"]
      : [
          "changed=$(find src public plugins package.json vite.config.ts .env \\( -name generated -o -name uploads -o -name node_modules \\) -prune -o -type f ! -name '*.gen.ts' -newer .output/nitro.json -print 2>/dev/null || true)",
          `[ -f .output/nitro.json ] && [ -z "$changed" ] || ${build}`,
        ]),
    // Cron refuses the built-in default. One process, so any random value does.
    `[ -n "$CRON_SECRET" ] || grep -qs '^CRON_SECRET=.' .env || export CRON_SECRET="$(node -p 'crypto.randomUUID()')"`,
    "vitnode db migrate --yes",
    "exec vitnode start",
    "",
  ].join("\n");
};

export const createStartScript = async ({
  root,
  ...options
}: Options & { root: string }) => {
  if (!hasStartScript(options)) return;
  await writeFile(join(root, "start.sh"), startScript(options), {
    mode: 0o755,
  });
};
