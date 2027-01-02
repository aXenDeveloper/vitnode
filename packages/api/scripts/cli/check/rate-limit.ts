import type { Visit } from "./visit";

/** Longer than the default window. Above it, something else refuses. */
const MAX_WAIT_SECONDS = 65;

/** Whether the API refused one of a page's own requests for being too many. */
export const wasLimited = ({ consoleErrors, failedRequests }: Visit): boolean =>
  failedRequests.some(({ status }) => status === 429) ||
  consoleErrors.some(text => /\b429\b/.test(text));

/**
 * Asks the API whether this computer spent its read limit, which the pages
 * and their server rendering share, and waits until the limit starts over.
 * Resolves with whether it had to wait.
 */
export const waitForRateLimit = async (
  api: URL,
  cookie: string,
): Promise<boolean> => {
  const response = await fetch(new URL("/api/@vitnode/core/site/status", api), {
    headers: cookie === "" ? {} : { Cookie: cookie },
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  await response?.body?.cancel();
  if (response?.status !== 429) return false;

  const seconds = Number(response.headers.get("retry-after") ?? 1);
  await new Promise(resolve =>
    setTimeout(resolve, (Math.min(seconds || 1, MAX_WAIT_SECONDS) + 1) * 1000),
  );

  return true;
};

/** Whether a VitNode API answers there, and not some other local program. */
export const isVitNodeApi = async (api: URL): Promise<boolean> => {
  const response = await fetch(new URL("/api/@vitnode/core/site/status", api), {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  const isJson =
    response?.headers.get("content-type")?.includes("json") ?? false;
  await response?.body?.cancel();

  return (
    response !== null &&
    (response.status === 429 || (response.status === 200 && isJson))
  );
};
