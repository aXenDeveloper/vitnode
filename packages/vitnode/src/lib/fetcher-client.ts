import { CAPTCHA_TOKEN_HEADER } from "@vitnode/api/lib/fetcher/request-context";

import type { RawApiFetchArgs } from "./fetcher/raw";
import type {
  FetcherCall,
  FetcherRequestOptions,
  RegisteredPluginId,
  ResponseFor,
} from "./fetcher/types";

import { coreFetcher } from "./fetcher/core";
import { withIdentityConfirmation } from "./fetcher/identity-confirmation";
import { isRateLimited, notifyRateLimited } from "./fetcher/rate-limit";
import { rawApiFetch } from "./fetcher/raw";
import { notifyIfReadOnly } from "./fetcher/read-only";

export type {
  AllEndpoints,
  ApiRequest,
  PluginEndpoints,
  PluginModulePath,
  PluginRouteMethod,
  PluginRoutePath,
  RegisteredPluginId,
  ResponseFor,
} from "./fetcher/types";
export type {
  ApiEndpoint,
  ApiPluginContract,
} from "@vitnode/api/lib/fetcher/contract";
export type { ApiPluginRegistry } from "@vitnode/api/lib/fetcher/registry";

/** What a browser call accepts besides the route and `args`. */
export type FetcherClientOptions = Omit<
  FetcherRequestOptions,
  "additionalHeaders" | "origin"
> & {
  /** Sent as `x-vitnode-captcha-token`, for routes built with `withCaptcha`. */
  captchaToken?: string;
  /**
   * Set to `false` when the caller tells the member about a `429` itself, such
   * as with a limit and a time the route names, so no second message appears.
   *
   * @default true
   */
  showsRateLimit?: boolean;
};

/**
 * The browser primitive the universal `fetcher` is built on, framework-neutral.
 * Use it only in code that never renders on a server; anything rendered by
 * TanStack Start uses `fetcher` from `@vitnode/core/tanstack/fetcher`.
 *
 * Sends `credentials: "include"` (the API may live on another origin) and
 * dispatches a `vitnode:rate-limit` window event on a `429`, unless
 * `showsRateLimit` is `false`, and a `vitnode:read-only` one when a read-only
 * site refuses the request. When a sensitive
 * route asks the member to confirm it is them, the "Confirm it's you" dialog
 * opens and the request is sent again; if they cancel, the `403` is returned
 * and `isIdentityConfirmationCancelled` is `true` for it.
 *
 * Resolves with the `Response` for every status except `500` - check `res.ok`
 * or `res.status` before reading the body; any other `4xx` or `5xx` is also
 * logged to the console. Rejects on a `500` (with the response body in the
 * message), on network failure, and before sending anything when a path
 * parameter is not one URL segment: pass text such as a slug through
 * `encodeURIComponent`.
 */
export async function fetcherClient<
  P extends RegisteredPluginId,
  M extends string,
  Path extends string,
  Method extends string,
>({
  args,
  captchaToken,
  formData,
  method,
  module,
  options,
  path,
  plugin,
  showsRateLimit = true,
  withPagination = false,
}: FetcherCall<P, M, Path, Method, FetcherClientOptions>): Promise<
  ResponseFor<P, M, Path, Method>
> {
  const additionalHeaders: Record<string, string> = {};

  if (captchaToken) {
    additionalHeaders[CAPTCHA_TOKEN_HEADER] = captchaToken;
  }

  const response = await withIdentityConfirmation(
    { module, path },
    async () =>
      await coreFetcher<P, M, Path, Method>({
        additionalHeaders,
        args,
        formData,
        method,
        module,
        options: { credentials: "include", ...options },
        path,
        plugin,
        withPagination,
      } as FetcherCall<P, M, Path, Method, FetcherRequestOptions>),
  );

  if (showsRateLimit && isRateLimited(response)) {
    notifyRateLimited(response);
  }
  await notifyIfReadOnly(response);

  return response;
}

/**
 * The one signature a fetch can have in **both** runtimes: the browser's, which
 * has no `allowSaveCookies`, forwarded headers or origin override. The universal
 * `fetcher` of `tanstack/fetcher` and `fetcherClient` both satisfy it, so a
 * feature can take its transport as an argument.
 */
export type UniversalFetcher = typeof fetcherClient;

/** {@link RawApiFetchArgs} minus the two fields only a server can act on. */
export type UniversalRawFetchArgs = Omit<
  RawApiFetchArgs,
  "additionalHeaders" | "origin"
>;

/**
 * An untyped call from the browser - the Content Engine's generated modules.
 *
 * `credentials: "include"` for the reason `fetcherClient` has it: the API's
 * origin may be a separate host, and a cross-origin `fetch` sends no cookie
 * without it. Asks to confirm it is the member like `fetcherClient` does.
 */
export const rawFetcherClient = async ({
  options,
  ...args
}: UniversalRawFetchArgs): Promise<Response> => {
  const response = await withIdentityConfirmation(
    args,
    async () =>
      await rawApiFetch({
        ...args,
        options: { credentials: "include", ...options },
      }),
  );
  await notifyIfReadOnly(response);

  return response;
};

/** The {@link UniversalFetcher} of untyped calls. See {@link rawFetcherClient}. */
export type UniversalRawFetcher = typeof rawFetcherClient;
