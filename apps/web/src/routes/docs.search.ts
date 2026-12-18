import { createFileRoute } from '@tanstack/react-router'

import { getDocsSearchPages } from '@/docs/search-data.server'
import { searchDocsPages } from '@/docs/search-pages'
import { DOCS_TEXT_CACHE_HEADERS } from '@/docs/text-cache.server'

export const Route = createFileRoute('/docs/search')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const query = url.searchParams.get('query')?.trim()
        if (!query) {
          return Response.json([], { headers: DOCS_TEXT_CACHE_HEADERS })
        }
        const pages = await getDocsSearchPages(url.origin)
        if (!Array.isArray(pages)) return pages

        return Response.json(searchDocsPages(pages, query), {
          headers: DOCS_TEXT_CACHE_HEADERS,
        })
      },
    },
  },
})
