import type {
  CookieConsentChoice,
  CookieConsentDecision,
  PublicCookieConsentConfig,
} from "@vitnode/api/lib/cookie-consent";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";

export const cookieConsentConfigQueryKey = [
  "@vitnode/core",
  "cookie-consent",
  "config",
] as const;

/**
 * The public cookie preferences (`GET /privacy/config`): the same for every
 * visitor and read only in the browser, after hydration, so shared HTML
 * never depends on them. Browser-only.
 */
export const cookieConsentConfigQueryOptions = () =>
  queryOptions({
    queryFn: async (): Promise<PublicCookieConsentConfig> => {
      const response = await fetcherClient({
        plugin: manifest.id,
        method: "get",
        module: "privacy",
        path: "/config",
      });
      if (!response.ok) {
        throw new Error(
          `The cookie preferences did not load (${response.status}).`,
        );
      }

      return await response.json();
    },
    queryKey: cookieConsentConfigQueryKey,
    retry: 1,
    staleTime: 5 * 60_000,
  });

/** How a choice ended. */
export type CookieConsentSaveOutcome =
  | { decision: CookieConsentDecision; status: "saved" }
  | { status: "failed" }
  | { status: "stale_policy" };

/**
 * Sends a choice (`PUT /privacy/consent`). The server sets the signed cookie;
 * the caller re-reads it from the store. Never throws. Browser-only.
 */
export const saveCookieConsentChoice = async (
  choice: CookieConsentChoice,
): Promise<CookieConsentSaveOutcome> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: choice },
      method: "put",
      module: "privacy",
      path: "/consent",
    });
    if (response.status === 409) return { status: "stale_policy" };
    if (!response.ok) return { status: "failed" };

    return { decision: await response.json(), status: "saved" };
  } catch {
    return { status: "failed" };
  }
};
