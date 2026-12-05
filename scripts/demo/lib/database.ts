import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { DemoSql } from "../types";

/**
 * Direct database and Redis access, for the one thing the APIs cannot do:
 * date demo content in the past. The clients come from `@vitnode/api`'s own
 * dependencies, so the demo adds none.
 */

const KEYS = [
  "POSTGRES_URL",
  "REDIS_URL",
  "REDIS_PASSWORD",
  "VITNODE_API_URL",
] as const;
export type DemoEnv = Partial<Record<(typeof KEYS)[number], string>>;

/** The connection settings and API origin: the environment first, then `apps/web/.env`. */
export const loadDemoEnv = async (repoRoot: string): Promise<DemoEnv> => {
  const env: DemoEnv = {};
  let file = "";
  try {
    file = await readFile(join(repoRoot, "apps/web/.env"), "utf8");
  } catch {
    // no .env: the environment only
  }
  for (const line of file.split("\n")) {
    const match = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    const key = match?.[1] as (typeof KEYS)[number] | undefined;
    if (!key || !KEYS.includes(key)) continue;
    env[key] = (match?.[2] ?? "").replace(/^(["'])(.*)\1$/, "$2");
  }
  for (const key of KEYS) {
    const value = process.env[key];
    if (value) env[key] = value;
  }

  return env;
};

const importFromApi = async (repoRoot: string, name: string) => {
  const require = createRequire(join(repoRoot, "packages/api/package.json"));

  return (await import(pathToFileURL(require.resolve(name)).href)) as Record<
    string,
    unknown
  >;
};

interface PostgresSql {
  begin: (run: (tx: PostgresSql) => Promise<unknown>) => Promise<unknown>;
  end: () => Promise<void>;
  unsafe: (
    query: string,
    params?: unknown[],
  ) => Promise<Record<string, unknown>[]>;
}

/** Runs `work` in one transaction: every date moves, or none does. */
export const withDemoDatabase = async (
  repoRoot: string,
  url: string,
  work: (sql: DemoSql) => Promise<void>,
): Promise<void> => {
  const postgres = (await importFromApi(repoRoot, "postgres")).default as (
    url: string,
    options: Record<string, unknown>,
  ) => PostgresSql;
  const client = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    await client.begin(async tx => {
      await work(async (query, params = []) => await tx.unsafe(query, params));
    });
  } finally {
    await client.end();
  }
};

interface RedisClient {
  connect: () => Promise<unknown>;
  del: (keys: string[]) => Promise<number>;
  destroy?: () => void;
  quit?: () => Promise<unknown>;
  scanIterator: (options: {
    COUNT: number;
    MATCH: string;
  }) => AsyncIterable<string | string[]>;
}

/**
 * Deletes the cached entries under `prefixes`, so pages and stats show the
 * new dates instead of what was cached a minute ago. Returns how many.
 */
export const purgeDemoCache = async (
  repoRoot: string,
  { password, url }: { password?: string; url: string },
  prefixes: string[],
): Promise<number> => {
  const { createClient } = (await importFromApi(repoRoot, "redis")) as {
    createClient: (options: Record<string, unknown>) => RedisClient;
  };
  const client = createClient({ password, url });
  await client.connect();
  let deleted = 0;
  try {
    for (const prefix of prefixes) {
      const match = `${prefix.replace(/[*?[\]\\]/g, "\\$&")}*`;
      for await (const batch of client.scanIterator({
        COUNT: 200,
        MATCH: match,
      })) {
        const keys = Array.isArray(batch) ? batch : [batch];
        if (keys.length > 0) deleted += await client.del(keys);
      }
    }
  } finally {
    await (client.quit?.() ?? Promise.resolve(client.destroy?.()));
  }

  return deleted;
};
