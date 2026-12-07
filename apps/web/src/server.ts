import handler from '@tanstack/react-start/server-entry'
import { withPageCache } from '@vitnode/core/tanstack/page-cache/server'
import { withSeo } from '@vitnode/core/tanstack/seo/server'
import { withSiteManifest } from '@vitnode/core/tanstack/site-settings/server'

import { unprefixedDocsPath } from './docs/redirects'
import { docsSitemapSource } from './docs/sitemap.server'
import { pageCacheBuildId, pageCacheRoutes } from './page-cache.gen'
import { sitemapManifest } from './sitemap-sources.gen'
import { vitNodeConfig } from './vitnode.config'
import { vitNodeServerConfig } from './vitnode.server.config'

// `withSeo` sits outside the page cache, so a cached page gets the same
// indexing policy as a fresh render. `withSiteManifest` serves the runtime
// `/site.webmanifest` before either of them.
const entry = withSiteManifest(
  withSeo(
    withPageCache(handler, {
      buildId: pageCacheBuildId,
      config: vitNodeConfig,
      routes: pageCacheRoutes,
    }),
    {
      config: vitNodeServerConfig,
      sitemap: sitemapManifest,
      sources: [docsSitemapSource],
    },
  ),
  { config: vitNodeConfig },
)

const DOCS_LOCALE_PREFIXES = vitNodeConfig.i18n.locales
  .map(({ code }) => code)
  .filter((code) => code !== vitNodeConfig.i18n.defaultLocale)

export default {
  fetch: async (request: Request, ...rest: never[]) => {
    if (request.method === 'GET' || request.method === 'HEAD') {
      const url = new URL(request.url)
      const docsPath = unprefixedDocsPath(url.pathname, DOCS_LOCALE_PREFIXES)

      if (docsPath !== undefined) {
        return new Response(null, {
          headers: { location: docsPath + url.search },
          status: 301,
        })
      }
    }

    return await entry.fetch(request, ...rest)
  },
}
