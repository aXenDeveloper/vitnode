import { createFileRoute } from '@tanstack/react-router'

import { readDocsAsset } from '@/docs/assets.server'
import { collectDocsSearchPages } from '@/docs/search-data.server'
import { DOCS_SEARCH_DATA_PATH } from '@/docs/shared'
import { DOCS_TEXT_CACHE_HEADERS } from '@/docs/text-cache.server'

// Prerendered (see `vite.config.ts`), so a build serves the file.
export const Route = createFileRoute('/docs/search-data.json')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const asset = await readDocsAsset(request.url, DOCS_SEARCH_DATA_PATH)
        if (asset) return asset

        return Response.json(await collectDocsSearchPages(), {
          headers: DOCS_TEXT_CACHE_HEADERS,
        })
      },
    },
  },
})
