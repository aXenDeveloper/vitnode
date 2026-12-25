import handler from "@tanstack/react-start/server-entry";
import { withPageCache } from "@vitnode/core/tanstack/page-cache/server";
import { withRedirects } from "@vitnode/core/tanstack/redirects/server";
import { withSeo } from "@vitnode/core/tanstack/seo/server";
import { withSiteManifest } from "@vitnode/core/tanstack/site-settings/server";

import {
  pageCacheBuildId,
  pageCacheRoutes,
  sitemapManifest,
} from "@/generated/server.gen";
import { vitNodeConfig } from "@/vitnode.config";
import { vitNodeServerConfig } from "@/vitnode.server.config";

// Serves pages whose route declares a `cache` policy from VitNode's HTML cache.
// Routes without one pass straight through. `withSeo` wraps it, so cached and
// fresh pages get the same indexing policy, and it serves `/robots.txt` and
// `/sitemap.xml` from `seo` in `vitnode.server.config.ts`. `withSiteManifest`
// serves `/site.webmanifest` from `webApp` in `vitnode.config.ts` and AdminCP
// → System → General.
const site = withSiteManifest(
  withSeo(
    withPageCache(handler, {
      buildId: pageCacheBuildId,
      config: vitNodeConfig,
      routes: pageCacheRoutes,
    }),
    { config: vitNodeServerConfig, sitemap: sitemapManifest },
  ),
  { config: vitNodeConfig },
);

// Resolve migrated URLs before the page cache. Empty rules return site unchanged.
export default withRedirects(site, { config: vitNodeServerConfig });
