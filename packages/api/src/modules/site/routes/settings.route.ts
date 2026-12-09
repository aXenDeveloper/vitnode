import type { Context } from "hono";

import { z } from "zod";

import { buildRoute } from "@/builders";
import { setPageCacheTags } from "@/lib/page-cache";
import {
  SITE_NAVIGATION_PAGE_CACHE_TAG,
  zodPublicSiteNavigation,
} from "@/lib/site-navigation";
import { loadPublicSiteNavigation } from "@/lib/site-navigation.server";
import {
  SITE_SETTINGS_PAGE_CACHE_TAG,
  zodPublicSiteSettings,
} from "@/lib/site-settings";
import { loadPublicSiteSettings } from "@/lib/site-settings.server";
import { canBypassSiteOffline, loadSiteStatus } from "@/lib/site-status.server";

const zodPublicSiteSettingsResponse = zodPublicSiteSettings.extend({
  navigation: zodPublicSiteNavigation.optional(),
});

/** Whether the visitor may see the site's menus: the offline gate's rule. */
const canSeeMenus = async (c: Context): Promise<boolean> => {
  const status = await loadSiteStatus(c).catch(() => null);

  return !status?.offline || (await canBypassSiteOffline(c));
};

export const siteSettingsRoute = buildRoute({
  // The offline page shows the site's name and logo too.
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The site's General settings as public overrides: name, short name, description, X profile, logo and favicon URLs, the default social image, app colors and app icons. Absent keys inherit the app's code defaults; `null` clears one. With `include=navigation`, also the published menus as `navigation` (see `GET /site/navigation`), so a page render needs one request. Served from the cache.",
    path: "/settings",
    request: {
      query: z.object({
        /** `navigation` adds the published menus to the answer. */
        include: z.enum(["navigation"]).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: zodPublicSiteSettingsResponse },
        },
        description: "Public General settings",
      },
    },
  },
  handler: async c => {
    const { include } = c.req.valid("query");
    if (include !== "navigation") {
      const settings = await loadPublicSiteSettings(c);
      setPageCacheTags(c, [SITE_SETTINGS_PAGE_CACHE_TAG]);

      return c.json(settings, 200);
    }

    const [settings, navigation] = await Promise.all([
      loadPublicSiteSettings(c),
      canSeeMenus(c).then(async allowed =>
        allowed ? await loadPublicSiteNavigation(c) : null,
      ),
    ]);
    setPageCacheTags(c, [
      SITE_SETTINGS_PAGE_CACHE_TAG,
      SITE_NAVIGATION_PAGE_CACHE_TAG,
    ]);
    if (navigation === null) {
      // The offline gate keeps the menus from this visitor: nothing built
      // from this answer may be shared.
      c.header("cache-control", "no-store");

      return c.json(settings, 200);
    }

    return c.json({ ...settings, navigation }, 200);
  },
});
