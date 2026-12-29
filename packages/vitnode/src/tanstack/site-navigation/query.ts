import type { QueryClient } from "@tanstack/react-query";
import type { PublicSiteNavigation } from "@vitnode/api/lib/site-navigation";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "../fetcher";

export type { PublicSiteNavigation } from "@vitnode/api/lib/site-navigation";

/**
 * Where the menus the page shows came from:
 *
 * - `server` - read during the server render (the root's settings request or
 *   `loadSiteNavigation`): the HTML already shows them, the browser asks
 *   again only with the next settings refresh;
 * - `client` - read by the browser after hydration;
 * - `static` - a prerendered page: built with the configured menus, the
 *   browser reads the published ones once it has hydrated;
 * - `unavailable` - the server could not read them: the configured menus,
 *   and the browser tries once after hydration.
 */
export type SiteNavigationSource =
  | "client"
  | "server"
  | "static"
  | "unavailable";

/**
 * The navigation query's data: serializable, so it travels with the HTML and
 * the browser knows how the page was rendered (`isPrerenderRequest()` cannot
 * tell in the browser).
 */
export interface SiteNavigationSnapshot {
  /** The published state, or `null` when none was read (`static`, `unavailable`). */
  navigation: null | PublicSiteNavigation;
  source: SiteNavigationSource;
}

export const siteNavigationQueryKey = [
  "@vitnode/core",
  "site-navigation",
] as const;

/** How long the browser keeps menus it read itself before asking again. */
export const SITE_NAVIGATION_CLIENT_STALE_TIME = 30_000;

/**
 * How fresh a snapshot is. One the server rendered stays as it is for the
 * life of the page (the root's settings refresh replaces it); one the browser
 * read is fresh for {@link SITE_NAVIGATION_CLIENT_STALE_TIME}; the
 * placeholders of a prerendered page or an outage are stale at once, so the
 * browser reads the published menus right after hydration.
 */
export const siteNavigationStaleTime = (
  snapshot: SiteNavigationSnapshot | undefined,
): number => {
  if (snapshot?.source === "server") return Number.POSITIVE_INFINITY;
  if (snapshot?.source === "client") return SITE_NAVIGATION_CLIENT_STALE_TIME;

  return 0;
};

/**
 * Which of two snapshots to keep: never one without menus over one with them
 * (a failed read keeps the last good menus), and never an older revision over
 * a newer one (a slow response cannot undo a newer one).
 */
export const newerSiteNavigationSnapshot = (
  current: SiteNavigationSnapshot | undefined,
  incoming: SiteNavigationSnapshot,
): SiteNavigationSnapshot => {
  if (!current?.navigation) return incoming;
  if (!incoming.navigation) return current;

  return incoming.navigation.revision < current.navigation.revision
    ? current
    : incoming;
};

/** Reads the published menus, navigation only - never the General settings. */
export const fetchPublicSiteNavigation = async (
  signal?: AbortSignal,
): Promise<PublicSiteNavigation> => {
  // Server-rendered snapshots need no validator download. For a live read,
  // start the validator alongside the request and always parse the response.
  const [response, { zodPublicSiteNavigation }] = await Promise.all([
    fetcher({
      plugin: manifest.id,
      method: "get",
      module: "site",
      options: signal ? { signal } : undefined,
      path: "/navigation",
    }),
    import("@vitnode/api/lib/site-navigation"),
  ]);
  if (!response.ok) {
    throw new Error(`The site navigation did not load (${response.status}).`);
  }

  return zodPublicSiteNavigation.parse(await response.json());
};

/**
 * The published menus (AdminCP → System → Navigation) as a TanStack Query:
 * one locale-neutral snapshot shared by the desktop header, the mobile bar
 * and its menu. In the browser it reads `GET /site/navigation` - which never
 * touches the General settings, so a prerendered page's metadata stays as
 * built - when the page was prerendered or the server could not read the
 * menus, and again {@link SITE_NAVIGATION_CLIENT_STALE_TIME} after a read of
 * its own. Universal.
 */
export const siteNavigationQueryOptions = () =>
  queryOptions({
    queryFn: async ({ signal }): Promise<SiteNavigationSnapshot> => ({
      navigation: await fetchPublicSiteNavigation(signal),
      source: "client",
    }),
    queryKey: siteNavigationQueryKey,
    refetchOnMount: true,
    retry: false,
    staleTime: query => siteNavigationStaleTime(query.state.data),
    structuralSharing: (current, incoming) =>
      newerSiteNavigationSnapshot(
        current as SiteNavigationSnapshot | undefined,
        incoming as SiteNavigationSnapshot,
      ),
  });

/**
 * Stores a snapshot, keeping the newer one (see
 * {@link newerSiteNavigationSnapshot}). Universal.
 */
export const seedSiteNavigation = (
  queryClient: QueryClient,
  snapshot: SiteNavigationSnapshot,
): void => {
  queryClient.setQueryData<SiteNavigationSnapshot>(
    siteNavigationQueryKey,
    current => newerSiteNavigationSnapshot(current, snapshot),
  );
};
