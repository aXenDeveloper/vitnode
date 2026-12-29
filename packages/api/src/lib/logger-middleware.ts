/* oxlint-disable no-console */
import type { Context } from "hono";

import { core_logs } from "@/database/logs";
import { requestOf } from "@/lib/request-scope";

type CoreLogsType = "debug" | "error" | "warn";

/**
 * `c.get("log")`: each method writes an entry to the `core_logs` table (shown
 * in AdminCP debug logs) with the request's plugin, path, IP and user, and
 * echoes it to the console. A script has no request: its entries say `SCRIPT`
 * and carry status `0`.
 */
export interface LoggerMiddlewareType {
  debug: (content: string) => Promise<void>;
  error: (content: string) => Promise<void>;
  warn: (content: string) => Promise<void>;
}

export const loggerMiddleware = (c: Context): LoggerMiddlewareType => {
  const logToDbAndConsole = async (content: string, type: CoreLogsType) => {
    const pluginId = c.get("plugin")?.id ?? "core";
    const ipAddress = c.get("ipAddress");

    const loggers: Record<CoreLogsType, (msg: string) => void> = {
      debug: msg =>
        console.debug(
          `\x1b[34m[VitNode]\x1b[0m \x1b[38;5;208mDebug (${pluginId})\x1b[0m: ${msg}`,
        ),
      error: msg =>
        console.error(
          `\x1b[34m[VitNode]\x1b[0m \x1b[31mError (${pluginId})\x1b[0m: ${msg}`,
        ),
      warn: msg =>
        console.warn(
          `\x1b[34m[VitNode]\x1b[0m \x1b[33mWarning (${pluginId})\x1b[0m: ${msg}`,
        ),
    };
    (loggers[type] ?? loggers.debug)(content);
    const request = requestOf(c);

    await c
      .get("db")
      .insert(core_logs)
      .values({
        pluginId,
        type,
        content,
        ipAddress,
        method: request?.method.toUpperCase() ?? "SCRIPT",
        path: request?.path ?? "script",
        userAgent: request?.header("User-Agent"),
        statusCode: request ? c.res.status : 0,
        userId: c.get("user")?.id,
      });
  };

  return {
    debug: async (content: string) => {
      await logToDbAndConsole(content, "debug");
    },
    error: async (content: string) => {
      await logToDbAndConsole(content, "error");
    },
    warn: async (content: string) => {
      await logToDbAndConsole(content, "warn");
    },
  };
};
