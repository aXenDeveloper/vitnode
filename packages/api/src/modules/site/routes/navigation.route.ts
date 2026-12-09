import { buildRoute } from "@/builders";
import { setPageCacheTags } from "@/lib/page-cache";
import {
  SITE_NAVIGATION_PAGE_CACHE_TAG,
  zodPublicSiteNavigation,
} from "@/lib/site-navigation";
import {
  loadPublicSiteNavigation,
  siteNavigationEtag,
} from "@/lib/site-navigation.server";

export const siteNavigationRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The published header and mobile bottom bar (AdminCP → System → Navigation), or `inherit` while the app's configured menus apply. The same for every visitor and language; labels carry all their translations. Served from the cache, with an `ETag` that changes with every save and reset.",
    path: "/navigation",
    responses: {
      200: {
        content: { "application/json": { schema: zodPublicSiteNavigation } },
        description: "Published navigation",
      },
      304: { description: "Unchanged since the `If-None-Match` ETag" },
    },
  },
  handler: async c => {
    const navigation = await loadPublicSiteNavigation(c);
    const etag = siteNavigationEtag(navigation);
    setPageCacheTags(c, [SITE_NAVIGATION_PAGE_CACHE_TAG]);
    // Revalidated on every use: a browser keeps one copy and asks with the
    // ETag, a shared cache never serves it without asking. Nothing here
    // depends on the visitor, so the answer is safe in any cache.
    c.header("cache-control", "no-cache");
    c.header("etag", etag);
    const asked = c.req.header("if-none-match");
    if (asked?.split(",").some(value => value.trim() === etag)) {
      return new Response(null, {
        headers: { "cache-control": "no-cache", etag },
        status: 304,
      });
    }

    return c.json(navigation, 200);
  },
});
