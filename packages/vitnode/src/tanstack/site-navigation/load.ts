import type { QueryClient } from "@tanstack/react-query";

import { isPrerenderRequest } from "../prerender";
import { markUncacheableRender } from "../site-settings/load";
import {
  fetchPublicSiteNavigation,
  seedSiteNavigation,
  siteNavigationQueryKey,
  type SiteNavigationSnapshot,
} from "./query";

/**
 * Loads the published menus for a host whose root loader does not call
 * `loadSiteSettings` (which already reads them in the same request as the
 * General settings). Call it in the loader of the layout that renders
 * `Header` or `MainHeader`.
 *
 * - A prerender reads nothing: built HTML shows the configured menus, and
 *   the browser applies the published ones after hydration.
 * - A server render reads `GET /site/navigation` once, unless the snapshot
 *   is already there; the HTML then shows the published menus.
 * - When the API cannot answer, the page shows the configured menus with
 *   `Cache-Control: no-store`, and the browser tries again after hydration.
 *
 * Never throws. Universal.
 *
 * @example
 * ```ts
 * // A custom root without loadSiteSettings
 * loader: async ({ context }) => {
 *   await loadSiteNavigation(context);
 * },
 * ```
 */
export const loadSiteNavigation = async ({
  queryClient,
}: {
  queryClient: QueryClient;
}): Promise<SiteNavigationSnapshot> => {
  if (isPrerenderRequest()) {
    const snapshot: SiteNavigationSnapshot = {
      navigation: null,
      source: "static",
    };
    seedSiteNavigation(queryClient, snapshot);

    return snapshot;
  }

  const current = queryClient.getQueryData<SiteNavigationSnapshot>(
    siteNavigationQueryKey,
  );
  if (current?.source === "server") return current;

  let snapshot: SiteNavigationSnapshot;
  try {
    snapshot = {
      navigation: await fetchPublicSiteNavigation(),
      source: "server",
    };
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.error("[VitNode] The site navigation could not be read.", error);
    markUncacheableRender();
    snapshot = { navigation: null, source: "unavailable" };
  }
  seedSiteNavigation(queryClient, snapshot);

  return snapshot;
};
