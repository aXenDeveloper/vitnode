import type { Context, ExecutionContext, MiddlewareHandler } from "hono";

import type { InProcessApiHandler } from "./fetcher/in-process-api.server";

import { CONTENT_HIDDEN_HEADER } from "../content/const";
import { IN_PROCESS_REQUEST_SCOPE, requestScopeOf } from "./request-scope";

declare module "hono" {
  interface ContextVariableMap {
    pageDataHandler?: InProcessApiHandler;
  }
}

const childRead = Symbol.for("vitnode.page-data.child");

/** Bind each API instance to its own page reads. Nested batches are disabled. */
export const pageDataMiddleware =
  (handle: InProcessApiHandler): MiddlewareHandler =>
  async (c, next) => {
    if (c.req.method === "GET" && !c.env?.[childRead]) {
      c.set("pageDataHandler", handle);
    }
    await next();
  };

export interface PagePart {
  body: unknown;
  path: string;
  private: boolean;
}

/**
 * Compose a page from a fixed set of GET routes selected by the plugin.
 * Pass server-defined paths only. Parameters must be encoded path segments
 * or URLSearchParams. A missing optional part falls back to its normal query.
 * The outer route must return private, no-store. Only successful JSON is
 * included, and never a hidden record: a part carries no headers, so its page
 * would lose `CONTENT_HIDDEN_HEADER` and show it as visible. Child reads run
 * the normal auth, rate limits and access checks.
 */
export const readPagePart = async (
  c: Context,
  path: string,
): Promise<null | PagePart> => {
  const handle = c.get("pageDataHandler");
  if (!handle || !path.startsWith("/api/")) return null;
  const url = new URL(path, c.req.url);
  if (url.pathname + url.search !== path || url.hash) return null;
  const headers = new Headers();
  for (const name of [
    "cookie",
    "user-agent",
    "accept-language",
    "origin",
    "authorization",
  ]) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }
  const env = {
    clientAddress: c.get("ipAddress"),
    [IN_PROCESS_REQUEST_SCOPE]: requestScopeOf(c),
    [childRead]: true,
  };
  let context: ExecutionContext | undefined;
  try {
    context = c.executionCtx;
  } catch {
    /* Optional on Bun and Node. */
  }
  const response = await handle(
    new Request(url, { headers, signal: c.req.raw.signal }),
    env,
    context,
  );
  if (
    response.status !== 200 ||
    !response.headers.get("content-type")?.startsWith("application/json") ||
    response.headers.has("set-cookie") ||
    response.headers.has(CONTENT_HIDDEN_HEADER)
  ) {
    await response.body?.cancel();
    return null;
  }
  return {
    path,
    body: await response.json(),
    private: /\b(?:private|no-store)\b/i.test(
      response.headers.get("cache-control") ?? "",
    ),
  };
};
