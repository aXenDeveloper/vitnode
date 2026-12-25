import type { APICallError } from "ai";

const DEFAULT_WAIT_MS = 60_000;

/** Google names the wait in the body, not in a header: `"retryDelay": "40s"`. */
const GOOGLE_RETRY_DELAY = /"retryDelay"\s*:\s*"([\d.]+)s"/;

/**
 * How long the provider wants callers to wait after it refused `error`'s call
 * because its rate limit or quota is used up (HTTP 429): a minute when it
 * doesn't say, `null` for any other failure.
 */
export const quotaWaitMsOf = (error: unknown): null | number => {
  if (
    !(error instanceof Error) ||
    !("statusCode" in error) ||
    error.statusCode !== 429
  ) {
    return null;
  }

  // Errors of the AI Gateway carry the status without the response.
  const { responseBody, responseHeaders } = error as Error &
    Partial<Pick<APICallError, "responseBody" | "responseHeaders">>;
  const retryAfter = responseHeaders?.["retry-after"];
  const candidates = [
    Number(responseHeaders?.["retry-after-ms"]),
    Number(retryAfter) * 1000,
    Date.parse(retryAfter ?? "") - Date.now(),
    Number(GOOGLE_RETRY_DELAY.exec(responseBody ?? "")?.[1]) * 1000,
  ];

  return candidates.find(ms => ms > 0) ?? DEFAULT_WAIT_MS;
};
