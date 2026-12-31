import type { QueryClient } from "@tanstack/react-query";
import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { createIsomorphicFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

import { isPrerenderRequest } from "../prerender";
import { seedSiteNavigation } from "../site-navigation/query";
import { rememberSiteSettings } from "./current";
import { siteSettingsWithNavigationQueryOptions } from "./query";

/**
 * Keeps a page rendered with a config fallback out of every cache: something
 * it depends on could not be read, so the page must not outlive the outage.
 * Universal; a no-op in the browser and outside a request.
 */
export const markUncacheableRender = createIsomorphicFn()
  .server(() => {
    try {
      setResponseHeader("cache-control", "no-store");
    } catch {
      // Outside a request scope.
    }
  })
  .client(() => undefined);

/**
 * The root route's loader step for AdminCP → System → General and
 * Navigation: loads the public settings snapshot and the published menus
 * once per render - one request (`GET /site/settings?include=navigation`),
 * served from the API's cache - and shares them with every `head`, the logo,
 * the icon links, the header menus and hydration. Call it in the root
 * `loader` before anything renders.
 *
 * - A prerender (`x-nitro-prerender`) loads nothing: built HTML uses the
 *   config defaults and the configured menus, with no API or database at
 *   build time. The browser applies the published menus after hydration;
 *   the General settings stay as built.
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
  if (isPrerenderRequest()) {
    seedSiteNavigation(queryClient, { navigation: null, source: "static" });

    return null;
  }

  try {
    const settings = await queryClient.query(
      siteSettingsWithNavigationQueryOptions(queryClient),
    );
    rememberSiteSettings(settings);

    return settings;
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.error("[VitNode] The site settings could not be read.", error);
    markUncacheableRender();
    rememberSiteSettings(null);
    seedSiteNavigation(queryClient, {
      navigation: null,
      source: "unavailable",
    });

    return null;
  }
};
