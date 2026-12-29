import type { QueryClient } from "@tanstack/react-query";
import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { queryOptions } from "@tanstack/react-query";
import { INHERITED_PUBLIC_SITE_NAVIGATION } from "@vitnode/api/lib/site-navigation-display";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "../fetcher";
import { seedSiteNavigation } from "../site-navigation/query";

export type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

export const siteSettingsQueryKey = ["@vitnode/core", "site-settings"] as const;

/** How long a browser keeps the settings before a navigation asks again. */
const SITE_SETTINGS_STALE_TIME = 5 * 60_000;

const fetchSiteSettings = async (): Promise<PublicSiteSettings> => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: {} },
    method: "get",
    module: "site",
    path: "/settings",
  });
  if (!response.ok) {
    throw new Error(`The site settings did not load (${response.status}).`);
  }

  return await response.json();
};

/**
 * The public General settings (AdminCP → System → General) as a TanStack
 * Query: the saved overrides of the site name, branding, social defaults and
 * app colors. One request per page render, the same for every visitor.
 * Universal.
 */
export const siteSettingsQueryOptions = () =>
  queryOptions({
    queryFn: fetchSiteSettings,
    queryKey: siteSettingsQueryKey,
    retry: false,
    staleTime: SITE_SETTINGS_STALE_TIME,
  });

/**
 * The root loader's variant of {@link siteSettingsQueryOptions}: the same
 * query key and General data, fetched as `/site/settings?include=navigation`
 * so the published menus arrive in the same request. They are stored under
 * the navigation query (`source: "server"`), never in the settings data, so
 * every General reader keeps its shape. An API that predates the option
 * leaves them out, which reads as inherited. Universal.
 */
export const siteSettingsWithNavigationQueryOptions = (
  queryClient: QueryClient,
) =>
  queryOptions({
    queryFn: async (): Promise<PublicSiteSettings> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: { include: "navigation" } },
        method: "get",
        module: "site",
        path: "/settings",
      });
      if (!response.ok) {
        throw new Error(`The site settings did not load (${response.status}).`);
      }
      const { navigation, ...settings } = await response.json();
      seedSiteNavigation(queryClient, {
        navigation: navigation ?? INHERITED_PUBLIC_SITE_NAVIGATION,
        source: "server",
      });

      return settings;
    },
    queryKey: siteSettingsQueryKey,
    retry: false,
    staleTime: SITE_SETTINGS_STALE_TIME,
  });
