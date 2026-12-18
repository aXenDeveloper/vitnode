import { createFileRoute } from '@tanstack/react-router'

import { readDocsPageTree } from '@/docs/icons.server'
import { DOCS_TEXT_CACHE_HEADERS } from '@/docs/text-cache.server'

// Only build-time navigation and icon nodes. No request or session data.
export const Route = createFileRoute('/docs/page-tree.json')({
  server: {
    handlers: {
      GET: async () =>
        Response.json(await readDocsPageTree(), {
          headers: DOCS_TEXT_CACHE_HEADERS,
        }),
    },
  },
})
