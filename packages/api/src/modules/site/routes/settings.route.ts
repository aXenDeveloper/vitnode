import { buildRoute } from "@/builders";
import { setPageCacheTags } from "@/lib/page-cache";
import {
  SITE_SETTINGS_PAGE_CACHE_TAG,
  zodPublicSiteSettings,
} from "@/lib/site-settings";
import { loadPublicSiteSettings } from "@/lib/site-settings.server";

export const siteSettingsRoute = buildRoute({
  // The offline page shows the site's name and logo too.
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The site's General settings as public overrides: name, short name, description, X profile, logo and favicon URLs, the default social image, app colors and app icons. Absent keys inherit the app's code defaults; `null` clears one. Served from the cache.",
    path: "/settings",
    responses: {
      200: {
        content: { "application/json": { schema: zodPublicSiteSettings } },
        description: "Public General settings",
      },
    },
  },
  handler: async c => {
    const settings = await loadPublicSiteSettings(c);
    setPageCacheTags(c, [SITE_SETTINGS_PAGE_CACHE_TAG]);

    return c.json(settings, 200);
  },
});
