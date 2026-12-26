import { createFileRoute } from '@tanstack/react-router'
import { fileDocsSearch } from '@vitnode/docs/files/search'

import { getDocsSearchPages } from '@/docs/search-data.server'
import { DOCS_TEXT_CACHE_HEADERS } from '@/docs/text-cache.server'

export const Route = createFileRoute('/docs/search')({
  server: {
    handlers: {
      GET: fileDocsSearch(getDocsSearchPages, DOCS_TEXT_CACHE_HEADERS),
    },
  },
})
