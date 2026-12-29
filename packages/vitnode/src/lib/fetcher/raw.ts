import { CONFIG } from "@vitnode/api/lib/config";

import { buildSearchParams } from "./helpers";

/** An untyped API call: the URL parts and the request, with nothing inferred. */
export interface RawApiFetchArgs {
  additionalHeaders?: HeadersInit;
  /** Sent as JSON, with a JSON `Content-Type`. Ignored when `formData` is set. */
  body?: unknown;
  /**
   * Raw `multipart/form-data` body. When set the JSON `Content-Type` is
   * omitted so the runtime can add the multipart boundary.
   */
  formData?: FormData;
  method: string;
  /** Module path under the plugin, e.g. `admin/content/articles`. */
  module: string;

  options?: Omit<RequestInit, "body" | "headers" | "method">;

  /**
   * The API's origin. Defaults to `VITNODE_API_URL`, else the page's origin in
   * a browser, else the configured web origin.
   */
  origin?: string;
  /**
   * Substituted as they are into `{name}` placeholders in `path`. Pass text
   * through `encodeURIComponent`: a value that could leave its segment throws.
   */
  params?: Record<string, unknown>;
  /** Route path within the module, e.g. `/` or `/{id}`. */
  path: string;
  pluginId: string;
  /** Inserted between the plugin id and the module in the URL. */
  prefixPath?: string;
  /** The search params; `undefined` values are left out. */
  query?: Record<string, string | string[] | undefined>;
  /** Adds cursor-pagination defaults to `query`: see `FetcherRequestOptions`. */
  withPagination?: boolean;
}

/**
 * Sends the built request somewhere other than the global `fetch` - the
 * server-side fetcher uses it to call an API mounted in the same process.
 */
export type ApiTransport = (request: Request) => Promise<Response>;

// What `new URL` reads as more than one segment. It also drops tabs and line
// breaks before it resolves dots, so `.<tab>.` would pass as `..` otherwise.
const PATH_BREAKING_CHARACTERS = /[/\\?#]|\p{Cc}/u;
const DOT_SEGMENT = /^(?:\.|%2e){1,2}\s*$/i;

/**
 * Every path parameter of every fetcher goes through here. A value that would
 * change which route is called is refused, not encoded: callers already encode
 * slugs and tokens, and encoding twice would break them.
 */
const pathSegmentOf = (name: string, value: unknown): string => {
  const segment = String(value);
  if (PATH_BREAKING_CHARACTERS.test(segment) || DOT_SEGMENT.test(segment)) {
    throw new Error(
      `[VitNode - API] The path parameter "${name}" must be one URL segment. Pass it through encodeURIComponent.`,
    );
  }

  return segment;
};

/**
 * The URL of an API call: `{origin}/api/{pluginId}{prefixPath}/{module}{path}?{query}`.
 *
 * @throws When a path parameter contains `/`, `\`, `?`, `#` or a control
 * character, or is a dot segment (`.`, `..`, `%2e%2e`).
 */
export const buildApiUrl = ({
  module,
  origin,
  params,
  path,
  pluginId,
  prefixPath = "",
  query,
  withPagination = false,
}: Pick<
  RawApiFetchArgs,
  | "module"
  | "origin"
  | "params"
  | "path"
  | "pluginId"
  | "prefixPath"
  | "query"
  | "withPagination"
>): URL => {
  // One pass, with a function: a value is never read as a placeholder or as a
  // `$` replacement pattern.
  const currentPath = params
    ? path.replaceAll(/\{([^{}]+)\}/g, (placeholder, name: string) =>
        Object.hasOwn(params, name)
          ? pathSegmentOf(name, params[name])
          : placeholder,
      )
    : path;

  const formattedPath = currentPath.startsWith("/")
    ? currentPath
    : `/${currentPath}`;

  const url = new URL(
    `/api/${pluginId}${prefixPath}/${module}${formattedPath === "/" ? "" : formattedPath}`,
    origin ?? CONFIG.api.origin,
  );

  if (query) {
    url.search = buildSearchParams({
      ...query,
      ...(withPagination && {
        first: query.last ? undefined : (query.first ?? "10"),
        search: query.search ?? "",
      }),
    }).toString();
  }

  return url;
};

/**
 * The untyped core of the fetcher: URL building, headers, and the error
 * logging every VitNode API call shares.
 *
 * Resolves with the `Response` for every status except `500` - check `res.ok`
 * or `res.status` before reading the body; any other `4xx` or `5xx` is also
 * logged to the console. Rejects on a `500` (with the response body in the
 * message), on network failure, and before sending anything when a path
 * parameter is not one URL segment (see {@link buildApiUrl}).
 */
export const rawApiFetch = async (
  {
    additionalHeaders = {},
    body,
    formData,
    method,
    options,
    ...urlArgs
  }: RawApiFetchArgs,
  transport?: ApiTransport,
): Promise<Response> => {
  const url = buildApiUrl(urlArgs);

  const headers = new Headers({
    ...(formData || body === undefined
      ? {}
      : { "Content-Type": "application/json" }),
    ...additionalHeaders,
  });

  // `options` first, so a caller reaching past the type cannot override the
  // fields computed here - a `get` must not leave as a `post`.
  const init: RequestInit = {
    ...options,
    method: method.toUpperCase(),
    headers,
    body: formData ?? (body === undefined ? undefined : JSON.stringify(body)),
  };
  const response = transport
    ? await transport(new Request(url, init))
    : await fetch(url, init);

  const loggedPath = url.pathname;

  if (response.status === 500) {
    const errorText = await response.text();
    throw new Error(
      // The body says what went wrong; `statusText` is only a fallback.
      `${response.status} - ${loggedPath}\n${errorText.trim() === "" ? response.statusText : errorText}`,
    );
  }

  if (response.status >= 400) {
    // Clone so the response body stays readable for the caller
    const errorText = await response.clone().text();
    // oxlint-disable-next-line no-console
    console.error(
      `\x1b[34m[VitNode - API]\x1b[0m \x1b[31m${response.status}\x1b[0m - \x1b[33m${loggedPath}\x1b[0m\n\x1b[36mError: ${errorText}\x1b[0m`,
    );
  }

  return response;
};
