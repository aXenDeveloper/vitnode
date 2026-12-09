import type { ExecutionContext } from "hono";

import type { IN_PROCESS_REQUEST_SCOPE } from "../request-scope";

/** What the API reads off `c.env` for a call made in process. */
export interface InProcessApiEnv {
  /** The socket address, for the API's client-IP fallback. */
  clientAddress?: string;
  /**
   * The page request the call is made for. Reads made for one render share
   * their request-level memos through it (see `requestScopeOf`).
   */
  [IN_PROCESS_REQUEST_SCOPE]?: object;
}

export type InProcessApiHandler = (
  request: Request,
  env?: InProcessApiEnv,
  executionCtx?: ExecutionContext,
) => Promise<Response> | Response;

const HANDLER_KEY = Symbol.for("vitnode.fetcher.in-process-api");

type HandlerHolder = typeof globalThis & {
  [HANDLER_KEY]?: InProcessApiHandler;
};

/**
 * Registered by an app that mounts the VitNode API in its own process, so the
 * server-side fetcher hands it the `Request` instead of sending it over the
 * network and back through the app's own request pipeline. Kept on
 * `globalThis` because the app's server entry and the fetcher can load this
 * module from different chunks.
 */
export const configureInProcessApi = (handler: InProcessApiHandler): void => {
  (globalThis as HandlerHolder)[HANDLER_KEY] = handler;
};

export const getInProcessApi = (): InProcessApiHandler | undefined =>
  (globalThis as HandlerHolder)[HANDLER_KEY];
