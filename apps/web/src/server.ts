import handler from '@tanstack/react-start/server-entry'
import { withPageCache } from '@vitnode/core/tanstack/page-cache/server'
import { withSeo } from '@vitnode/core/tanstack/seo/server'
import { withSiteManifest } from '@vitnode/core/tanstack/site-settings/server'

import { unprefixedDocsPath } from './docs/redirects'
import { docsSitemapSource } from './docs/sitemap.server'
import { pageCacheBuildId, pageCacheRoutes } from './page-cache.gen'
import { withSlowRequestLog } from './server/slow-request-log'
import { unprefixedEnglishOnlyPath } from './site/english-only'
import { ENGLISH_ONLY_PATHS } from './site/prerender'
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
      sources: [
        docsSitemapSource,
        {
          id: 'marketing',
          urls: () => ENGLISH_ONLY_PATHS.map((path) => ({ path })),
        },
      ],
    },
  ),
  { config: vitNodeConfig },
)

const NON_DEFAULT_LOCALES = vitNodeConfig.i18n.locales
  .map(({ code }) => code)
  .filter((code) => code !== vitNodeConfig.i18n.defaultLocale)

const fetch = async (request: Request, ...rest: never[]) => {
  if (request.method === 'GET' || request.method === 'HEAD') {
    const url = new URL(request.url)
    const englishPath =
      unprefixedDocsPath(url.pathname, NON_DEFAULT_LOCALES) ??
      unprefixedEnglishOnlyPath(url.pathname, NON_DEFAULT_LOCALES)

    if (englishPath !== undefined) {
      return new Response(null, {
        headers: { location: englishPath + url.search },
        status: 301,
      })
    }
  }

  return await entry.fetch(request, ...rest)
}

export default {
  fetch: import.meta.env.DEV ? withSlowRequestLog(fetch) : fetch,
}
