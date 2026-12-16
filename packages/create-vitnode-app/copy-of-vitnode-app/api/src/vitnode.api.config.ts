import { coreRelations } from "@vitnode/api/database/relations";
import { postgresDatabase } from "@vitnode/api/lib/postgres-database";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { config } from "dotenv";

// `.env.local` first: it holds the service keys generated for this project
// and wins over a shared `.env`.
config({
  path: [".env.local", ".env"],
  quiet: true,
});

export const POSTGRES_URL =
  process.env.POSTGRES_URL ?? "postgresql://root:root@localhost:5432/vitnode";

export const vitNodeApiConfig = buildApiConfig({
  plugins: [],
  
  i18n: {
    defaultLocale: "en",
    locales: [{ code: "en", name: "English" }],
    /**
     * Explicit, because this API renders emails on a server: without one, dates
     * format in whatever zone the host happens to run in.
     */
    timeZone: "UTC",
  },
  // Bun's native Bun.SQL when the app runs on Bun, postgres.js on Node.
  dbProvider: postgresDatabase({
    url: POSTGRES_URL,
    relations: coreRelations,
  }),
  // Redis is opt-in: only enabled when REDIS_URL is set. Without it the cache
  // is a no-op, the rate limiter uses in-memory storage, and WebSockets run in
  // single-instance mode.
  redis: process.env.REDIS_URL
    ? { url: process.env.REDIS_URL, password: process.env.REDIS_PASSWORD }
    : undefined,
  metadata: {
    title: "VitNode API",
    shortTitle: "VitNode",
  },
});
