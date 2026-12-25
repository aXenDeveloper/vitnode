import type { Context, HonoRequest } from "hono";

/**
 * Where the server-side fetcher puts the page request an in-process API call
 * belongs to, on the `env` it hands the API. A symbol, so no Worker binding
 * or adapter field can collide with it.
 */
export const IN_PROCESS_REQUEST_SCOPE = Symbol.for(
  "vitnode.fetcher.request-scope",
);

/**
 * Marks a context that belongs to no HTTP request, such as the one
 * `withServerContext` opens for a script. A symbol from the registry, so a
 * second copy of this module still recognises it.
 */
export const NO_REQUEST = Symbol.for("vitnode.context.no-request");

/** Whether `c` was opened outside any HTTP request. */
export const hasNoRequest = (c: Context): boolean =>
  Reflect.get(c, NO_REQUEST) === true;

/**
 * The request behind `c`, or `undefined` in a script. For shared services that
 * only use a request as a hint (a language, a user agent) - code that needs one
 * reads `c.req`, which throws a clear error in a script.
 */
export const requestOf = (c: Context): HonoRequest | undefined =>
  hasNoRequest(c) ? undefined : c.req;

const SHARED_METHODS = new Set(["GET", "HEAD"]);

/**
 * Whether the request only reads (`GET`/`HEAD`). Memos of data a write may
 * change mid-request (a container tree a move rewrites) are kept to reads.
 */
export const isReadRequest = (c: Context): boolean => {
  // Contexts built for background work (and tests) may carry no request.
  const method = requestOf(c)?.method;

  return method !== undefined && SHARED_METHODS.has(method);
};

/**
 * The object request-level memos are keyed by. Usually the request's own
 * context. A read (`GET`/`HEAD`) made in process for a page render shares the
 * scope of that render instead, so the API calls one SSR page makes read the
 * same roles, access rules and container trees once rather than once per call.
 * Writes always get their own scope: they must read what they are about to
 * change, live. Server-only.
 */
export const requestScopeOf = (c: Context): object => {
  if (!isReadRequest(c)) return c;

  const env: unknown = c.env;
  if (typeof env !== "object" || env === null) return c;
  const scope: unknown = Reflect.get(env, IN_PROCESS_REQUEST_SCOPE);

  return typeof scope === "object" && scope !== null ? scope : c;
};

/**
 * One memo table per request scope (see {@link requestScopeOf}): `load` runs
 * once per key and scope, and a rejected load is forgotten so the next caller
 * tries again instead of inheriting the failure.
 */
export const createRequestMemo = <T>() => {
  const scopes = new WeakMap<object, Map<string, Promise<T>>>();

  return {
    get: async (c: Context, key: string, load: () => Promise<T>) => {
      const scope = requestScopeOf(c);
      let memo = scopes.get(scope);
      if (!memo) {
        memo = new Map();
        scopes.set(scope, memo);
      }

      const remembered = memo.get(key);
      if (remembered) return await remembered;

      const promise = load();
      memo.set(key, promise);
      promise.catch(() => {
        if (memo.get(key) === promise) memo.delete(key);
      });

      return await promise;
    },
    /** Drops everything this request's scope remembered. */
    forget: (c: Context): void => {
      scopes.delete(requestScopeOf(c));
    },
  };
};

/**
 * One viewer-independent value for all reads of a page. Authorization must
 * still run in each caller. Writes have their own scope and can invalidate
 * a snapshot after commit. Server-only.
 */
export const createRequestSnapshot = <T>(load: (c: Context) => Promise<T>) => {
  const memo = createRequestMemo<T>();

  return {
    forget: memo.forget,
    get: async (c: Context) => await memo.get(c, "", async () => load(c)),
  };
};
