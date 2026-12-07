import type { QueryClient } from "@tanstack/react-query";
import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { createIsomorphicFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

import { isPrerenderRequest } from "../prerender";
import { rememberSiteSettings } from "./current";
import { siteSettingsQueryOptions } from "./query";

/**
 * Keeps a page rendered with the config fallback out of every cache: the
 * settings could not be read, so the page must not outlive the outage.
 */
const markFallbackResponse = createIsomorphicFn()
  .server(() => {
    try {
      setResponseHeader("cache-control", "no-store");
    } catch {
      // Outside a request scope.
    }
  })
  .client(() => undefined);

/**
 * The root route's loader step for AdminCP → System → General: loads the
 * public settings snapshot once per render - one request, served from the
 * API's cache - and shares it with every `head`, the logo, the icon links
 * and hydration. Call it in the root `loader` before anything renders.
 *
 * - A prerender (`x-nitro-prerender`) loads nothing: built HTML uses the
 *   config defaults, with no API or database at build time.
 * - When the API cannot answer, the page renders with the config defaults
 *   and `Cache-Control: no-store`, so the fallback is never cached or saved.
 *
 * Never throws. Universal.
 *
 * @example
 * ```ts
 * // src/routes/__root.tsx
 * loader: async ({ context }) => {
 *   await loadSiteSettings(context);
 * },
 * ```
 */
export const loadSiteSettings = async ({
  queryClient,
}: {
  queryClient: QueryClient;
}): Promise<null | PublicSiteSettings> => {
  if (isPrerenderRequest()) return null;

  try {
    const settings = await queryClient.query(siteSettingsQueryOptions());
    rememberSiteSettings(settings);

    return settings;
  } catch {
    markFallbackResponse();
    rememberSiteSettings(null);

    return null;
  }
};
