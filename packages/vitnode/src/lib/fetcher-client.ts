import { CAPTCHA_TOKEN_HEADER } from "@vitnode/api/lib/fetcher/request-context";

import type { RawApiFetchArgs } from "./fetcher/raw";
import type {
  FetcherCall,
  FetcherRequestOptions,
  RegisteredPluginId,
  ResponseFor,
} from "./fetcher/types";

import { withAdminReauth } from "./fetcher/admin-reauth";
import { coreFetcher } from "./fetcher/core";
import { isRateLimited, notifyRateLimited } from "./fetcher/rate-limit";
import { rawApiFetch } from "./fetcher/raw";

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
};

/**
 * The browser primitive the universal `fetcher` is built on, framework-neutral.
 * Use it only in code that never renders on a server; anything rendered by
 * TanStack Start uses `fetcher` from `@vitnode/core/tanstack/fetcher`.
 *
 * Sends `credentials: "include"` (the API may live on another origin) and
 * dispatches a `vitnode:rate-limit` window event on a `429`. An AdminCP
 * request refused with `ADMIN_REAUTH_REQUIRED` opens the AdminCP confirmation
 * dialog, when one is mounted, and is sent once more only after the
 * administrator confirms their identity and approves the change.
 *
 * Resolves with the `Response` for every status except `500` - check `res.ok`
 * or `res.status` before reading the body; any other `4xx` or `5xx` is also
 * logged to the console. Rejects on a `500` (with the response body in the
 * message) and on network failure.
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
  withPagination = false,
}: FetcherCall<P, M, Path, Method, FetcherClientOptions>): Promise<
  ResponseFor<P, M, Path, Method>
> {
  const additionalHeaders: Record<string, string> = {};

  if (captchaToken) {
    additionalHeaders[CAPTCHA_TOKEN_HEADER] = captchaToken;
  }

  const send = async () =>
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
    } as FetcherCall<P, M, Path, Method, FetcherRequestOptions>);

  // A sensitive AdminCP change refused for want of a recent confirmation is
  // confirmed in the AdminCP dialog and sent once more; anything else passes
  // straight through.
  const response = (
    module.startsWith("admin")
      ? await withAdminReauth(send, () => ({
          method,
          module,
          params:
            (args as undefined | { params?: Record<string, unknown> })
              ?.params ?? {},
          path,
          plugin,
        }))
      : await send()
  ) as Awaited<ReturnType<typeof send>>;

  if (isRateLimited(response)) {
    notifyRateLimited(response);
  }

  return response;
}

/**
 * The one signature a fetch can have in **both** runtimes.
 *
 * The browser's, deliberately: it is the narrower of the two, so a call typed
 * against it carries no `allowSaveCookies`, no forwarded headers and no origin
 * override - none of which a browser can honour. `tanstack/fetcher`'s universal
 * `fetcher` and this module's `fetcherClient` both satisfy it, which is what
 * lets a feature take its transport as an argument.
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
 * without it.
 */
export const rawFetcherClient = async ({
  options,
  ...args
}: UniversalRawFetchArgs): Promise<Response> =>
  await rawApiFetch({
    ...args,
    options: { credentials: "include", ...options },
  });

/** The {@link UniversalFetcher} of untyped calls. See {@link rawFetcherClient}. */
export type UniversalRawFetcher = typeof rawFetcherClient;
