import { buildRoute } from "@/builders";
import {
  COOKIE_CONSENT_PAGE_CACHE_TAG,
  zodPublicCookieConsentConfig,
} from "@/lib/cookie-consent";
import { loadPublicCookieConsentConfig } from "@/lib/cookie-consent.server";
import { setPageCacheTags } from "@/lib/page-cache";

export const cookieConsentConfigRoute = buildRoute({
  // The offline page links the cookie settings too.
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The cookie preferences every visitor sees: active purposes with their fingerprints, enabled integrations with their provider, storage and events, core's necessary storage, the wording overrides and the policy version. The same for everyone and never tied to a browser - the visitor's own decision is read from `GET /privacy/consent`.",
    path: "/config",
    responses: {
      200: {
        content: {
          "application/json": { schema: zodPublicCookieConsentConfig },
        },
        description: "Public cookie preferences",
      },
    },
  },
  handler: async c => {
    const config = await loadPublicCookieConsentConfig(c);
    setPageCacheTags(c, [COOKIE_CONSENT_PAGE_CACHE_TAG]);
    c.header("cache-control", "public, max-age=60, stale-while-revalidate=300");

    return c.json(config, 200);
  },
});
