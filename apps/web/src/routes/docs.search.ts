import { createFileRoute } from '@tanstack/react-router'
import { componentNameToIconName } from '@vitnode/core/lib/emoji-icon'

import { getDocsSearchPages } from '@/docs/search-data.server'
import { searchDocsPages } from '@/docs/search-pages'
import { DOCS_TEXT_CACHE_HEADERS, source } from '@/docs/source.server'

const MAX_QUERY_LENGTH = 100

const pageIconOf = (url: string): string | undefined => {
  const icon = source.getPageByHref(url)?.page.data.icon

  return icon ? componentNameToIconName(icon) : undefined
}

export const Route = createFileRoute('/docs/search')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const query = url.searchParams.get('query')?.trim()
        if (!query) {
          return Response.json([], { headers: DOCS_TEXT_CACHE_HEADERS })
        }
        // Computed per request; the URL carries the query, so a CDN keys its
        // copy by it.
        const results = searchDocsPages(
          await getDocsSearchPages(url.origin),
          query.slice(0, MAX_QUERY_LENGTH),
        )

        return Response.json(
          results.map((result) =>
            result.type === 'page'
              ? { ...result, icon: pageIconOf(result.url) }
              : result,
          ),
          { headers: DOCS_TEXT_CACHE_HEADERS },
        )
      },
    },
  },
})
