import type { DocsSearchPage } from './search-pages'

import { searchDocsPages } from './search-pages'
import { DOCS_SEARCH_DATA_PATH } from './shared'

const loadPages = async (): Promise<DocsSearchPage[]> => {
  const response = await fetch(DOCS_SEARCH_DATA_PATH)
  if (!response.ok) throw new Error('Docs search data unavailable')

  return await response.json()
}

// Share the first download even if typing aborts the first search. Each query
// owns a separate reply port, so late results cannot replace a newer query.
let pages: Promise<DocsSearchPage[]> | undefined
self.onmessage = async ({ data, ports }: MessageEvent<string>) => {
  const reply = ports[0]
  try {
    pages ??= loadPages()
    reply.postMessage(searchDocsPages(await pages, data))
  } catch {
    reply.postMessage(null)
  } finally {
    reply.close()
  }
}
