import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "../fetcher";

export type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

export const siteSettingsQueryKey = ["@vitnode/core", "site-settings"] as const;

/** How long a browser keeps the settings before a navigation asks again. */
const SITE_SETTINGS_STALE_TIME = 5 * 60_000;

const fetchSiteSettings = async (): Promise<PublicSiteSettings> => {
  const response = await fetcher({
    plugin: manifest.id,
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
