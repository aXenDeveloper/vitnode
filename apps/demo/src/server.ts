import handler from '@tanstack/react-start/server-entry'
import { withPageCache } from '@vitnode/core/tanstack/page-cache/server'
import { withRedirects } from '@vitnode/core/tanstack/redirects/server'
import { withSeo } from '@vitnode/core/tanstack/seo/server'
import { withSiteManifest } from '@vitnode/core/tanstack/site-settings/server'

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

export default {
  fetch: import.meta.env.DEV ? withSlowRequestLog(entry.fetch) : entry.fetch,
}
