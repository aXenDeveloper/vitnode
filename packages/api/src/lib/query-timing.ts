import type { Logger } from "drizzle-orm/logger";
import type { MiddlewareHandler } from "hono";

import { AsyncLocalStorage } from "node:async_hooks";

import { CONFIG } from "./config";

/** @internal Per-request counts only. No SQL, parameters or paths are collected. */
export const createQueryTiming = () => {
  const requests = new AsyncLocalStorage<{ count: number }>();
  const logger: Logger = {
    logQuery: () => {
      const current = requests.getStore();
      if (current) current.count++;
    },
  };
  const middleware: MiddlewareHandler = async (c, next) => {
    const current = { count: 0 };
    const start = performance.now();
    await requests.run(current, next);
    const duration = (performance.now() - start).toFixed(1);
    c.header(
      "Server-Timing",
      `api;dur=${duration}, sql;desc="${String(current.count)} queries"`,
      { append: true },
    );
  };

  return { logger, middleware };
};

/** @internal Opt in before boot. Production never exposes timing headers here. */
export const queryTiming =
  CONFIG.node_development && process.env.VITNODE_DEV_TIMING === "1"
    ? createQueryTiming()
    : undefined;
