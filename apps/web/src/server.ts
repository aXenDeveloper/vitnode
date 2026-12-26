import handler from '@tanstack/react-start/server-entry'
import { withPageCache } from '@vitnode/core/tanstack/page-cache/server'
import { withRedirects } from '@vitnode/core/tanstack/redirects/server'
import { withSeo } from '@vitnode/core/tanstack/seo/server'
import { withSiteManifest } from '@vitnode/core/tanstack/site-settings/server'

import { unprefixedDocsPath } from './docs/redirects'
import { docsSitemapSource } from './docs/sitemap.server'
import {
  pageCacheBuildId,
  pageCacheRoutes,
  sitemapManifest,
} from './generated/server.gen'
import { help } from './help.config'
import { withSlowRequestLog } from './server/slow-request-log'
import { vitNodeConfig } from './vitnode.config'
import { vitNodeServerConfig } from './vitnode.server.config'

// `withSeo` sits outside the page cache, so a cached page gets the same
// indexing policy as a fresh render. `withSiteManifest` serves the runtime
// `/site.webmanifest` before either of them.
const site = withSiteManifest(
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
          id: 'help',
          urls: async () => {
            const { handbookSitemap } = await import('./handbook.server')
            return handbookSitemap(
              help.baseUrl,
              vitNodeConfig.i18n.defaultLocale,
            )
          },
        },
      ],
    },
  ),
  { config: vitNodeConfig },
)

const entry = withRedirects(site, { config: vitNodeServerConfig })

const NON_DEFAULT_LOCALES = vitNodeConfig.i18n.locales
  .map(({ code }) => code)
  .filter((code) => code !== vitNodeConfig.i18n.defaultLocale)

const fetch = async (request: Request, ...rest: never[]) => {
  if (request.method === 'GET' || request.method === 'HEAD') {
    const url = new URL(request.url)
    const englishPath = unprefixedDocsPath(url.pathname, NON_DEFAULT_LOCALES)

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
