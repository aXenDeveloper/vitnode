import { serveStatic } from "@hono/node-server/serve-static";
import { LocalStorageAdapter } from "@vitnode/api/adapters/storage/local";
import { coreRelations } from "@vitnode/api/database/relations";
import { postgresDatabase } from "@vitnode/api/lib/postgres-database";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { NodeCronAdapter } from "@vitnode/node-cron";

import { contentModules, frontendPlugins } from "./generated/api-config.gen";
import { vitNodeConfig } from "./vitnode.config";

export const POSTGRES_URL =
  process.env.POSTGRES_URL ??
  process.env.DATABASE_URL ??
  "postgresql://root:root@localhost:5432/vitnode";

export const vitNodeApiConfig = buildApiConfig({
  metadata: {
    title: "{{TITLE}}",
    shortTitle: "{{TITLE}}",
  },
  plugins: [],
  contentModules,
  frontendPlugins,
  i18n: vitNodeConfig.i18n,
  // Bun's native Bun.SQL when the app runs on Bun, postgres.js on Node.
  dbProvider: postgresDatabase({
    url: POSTGRES_URL,
    relations: coreRelations,
  }),
  // Avatars, covers and other uploads, on this server's disk. Back the folder up.
  storage: {
    adapter: LocalStorageAdapter({ directory: "storage/uploads", serveStatic }),
  },
  // Runs the plugins' scheduled jobs inside this process.
  cron: NodeCronAdapter(),
  // Redis is opt-in: only enabled when REDIS_URL is set. Without it the cache
  // is a no-op, the rate limiter uses in-memory storage, and WebSockets run in
  // single-instance mode.
  redis: process.env.REDIS_URL
    ? { url: process.env.REDIS_URL, password: process.env.REDIS_PASSWORD }
    : undefined,
});
