// Copied over the demo config inside the disposable build only.
import { LocalStorageAdapter } from "@vitnode/api/adapters/storage/local";
import { coreRelations } from "@vitnode/api/database/relations";
import { postgresDatabase } from "@vitnode/api/lib/postgres-database";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { blogApiPlugin } from "@vitnode/blog/config.api";
import { forumApiPlugin } from "@vitnode/forum/config.api";

import { contentModules, frontendPlugins } from "./generated/api-config.gen";
import { appMessages } from "./locales/app";
import { vitNodeConfig } from "./vitnode.config";

export const POSTGRES_URL =
  process.env.POSTGRES_URL ?? "postgresql://bench:bench@db/bench";
const budget = { points: 60000, duration: 60 };

export const vitNodeApiConfig = buildApiConfig({
  plugins: [blogApiPlugin(), forumApiPlugin()],
  contentModules,
  frontendPlugins,
  storage: { adapter: LocalStorageAdapter() },
  i18n: { ...vitNodeConfig.i18n, messages: appMessages },
  authorization: {
    cookieSecure: false,
    twoFactor: { requireForAdmins: false },
  },
  dbProvider: postgresDatabase({ url: POSTGRES_URL, relations: coreRelations }),
  redis: process.env.REDIS_URL ? { url: process.env.REDIS_URL } : undefined,
  rateLimiter:
    process.env.BENCH_LIMITS === "capacity"
      ? {
          auth: budget,
          read: budget,
          write: budget,
          contentWrite: budget,
          safety: budget,
        }
      : undefined,
  metadata: {
    title: "VitNode",
    shortTitle: "VitNode",
    description: vitNodeConfig.metadata.description,
  },
});
