import { createFileRoute } from '@tanstack/react-router'

import { collectDocsSearchPages } from '@/docs/search-data.server'
import { DOCS_TEXT_CACHE_HEADERS } from '@/docs/source.server'

// Prerendered (see `vite.config.ts`), so a build serves the file.
export const Route = createFileRoute('/docs/search-data.json')({
  server: {
    handlers: {
      GET: async () =>
        Response.json(await collectDocsSearchPages(), {
          headers: DOCS_TEXT_CACHE_HEADERS,
        }),
    },
  },
})
