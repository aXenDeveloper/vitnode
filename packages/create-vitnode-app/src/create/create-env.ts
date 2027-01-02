import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";

type Options = Pick<
  CreateCliReturn,
  "databaseUrl" | "docker" | "mode" | "monorepo" | "port"
>;

type Variables = Record<string, string>;

/** What `docker-compose.yml` starts PostgreSQL with. */
export const DEFAULT_DATABASE_URL =
  "postgresql://root:root@localhost:5432/vitnode";

const DOCKER_VARIABLES: Variables = {
  POSTGRES_NAME: "vitnode",
  POSTGRES_PASSWORD: "root",
  POSTGRES_USER: "root",
  REDIS_PASSWORD: "root",
  REDIS_URL: "redis://localhost:6379",
};

const isPostgresUrl = (value: string | undefined): value is string =>
  ["postgres:", "postgresql:"].includes(URL.parse(value ?? "")?.protocol ?? "");

/** The connection string from the flag, else the one the shell already has. */
export const databaseUrlOf = (
  { databaseUrl }: Pick<Options, "databaseUrl">,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined =>
  databaseUrl ?? [env.POSTGRES_URL, env.DATABASE_URL].find(isPostgresUrl);

const localUrl = (port: number) => `http://localhost:${String(port)}`;

/** The `.env` of each app, by folder relative to the project root. */
export const envVariables = (
  options: Options,
  {
    cronSecret = randomBytes(32).toString("hex"),
    env,
  }: { cronSecret?: string; env?: NodeJS.ProcessEnv } = {},
): Record<string, Variables> => {
  const { docker, mode, monorepo, port } = options;
  const database: Variables = {
    POSTGRES_URL: databaseUrlOf(options, env) ?? DEFAULT_DATABASE_URL,
    ...(docker ? DOCKER_VARIABLES : {}),
  };

  if (mode === "singleApp") {
    return {
      [monorepo ? "apps/web" : "."]: {
        ...database,
        CRON_SECRET: cronSecret,
        PORT: String(port ?? 3000),
        VITNODE_WEB_URL: localUrl(port ?? 3000),
      },
    };
  }

  const webPort = mode === "apiMonorepo" ? (port ?? 3000) : 3000;
  const apiPort =
    mode === "onlyApi" ? (port ?? 8000) : webPort === 8000 ? 8001 : 8000;
  const shared: Variables = {
    CRON_SECRET: cronSecret,
    VITNODE_API_URL: localUrl(apiPort),
    VITNODE_WEB_URL: localUrl(webPort),
  };

  return {
    [monorepo || mode === "apiMonorepo" ? "apps/api" : "."]: {
      ...database,
      ...shared,
      PORT: String(apiPort),
    },
    ...(mode === "apiMonorepo"
      ? { "apps/web": { ...shared, PORT: String(webPort) } }
      : {}),
  };
};

/** Adds the variables a file does not set yet, and keeps the ones it does. */
export const mergeEnv = (content: string, variables: Variables): string => {
  const missing = Object.entries(variables).filter(
    ([name]) =>
      !new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`, "m").test(content),
  );
  if (missing.length === 0) return content;
  const separator = content === "" || content.endsWith("\n") ? "" : "\n";

  return `${content}${separator}${missing
    .map(([name, value]) => `${name}=${quoteEnv(value)}\n`)
    .join("")}`;
};

/** `#` starts a comment and `$` a variable in an unquoted `.env` value. */
const quoteEnv = (value: string): string =>
  /^[\w:/?=&%.,@+~!*-]*$/.test(value) ? value : `'${value}'`;

/**
 * Writes each app's `.env`, so `dev`, `build` and `start` run without another
 * step. Readable by its owner only, and ignored by git.
 */
export const createEnvFiles = async ({
  root,
  ...options
}: Options & { root: string }) => {
  for (const [dir, variables] of Object.entries(envVariables(options))) {
    const path = join(root, dir, ".env");
    const existing = existsSync(path) ? await readFile(path, "utf-8") : "";
    await writeFile(path, mergeEnv(existing, variables), { mode: 0o600 });
  }
};
