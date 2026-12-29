import '@tanstack/react-start/server-only'
import { CONFIG } from '@vitnode/api/lib/config'
import { filesFor } from '@vitnode/docs/public/data'
import { isPage } from '@vitnode/docs/public/catalog'
import type { DocItem } from '@vitnode/docs/api/types'

import { apiBridge } from './server/vitnode-api.server'

// Sitemap requests run before the TanStack request middleware. Use the
// in-process API directly, without access to any visitor's cookies.
export async function handbookSitemap(base: string, locale: string) {
  const url = new URL('/api/@vitnode/docs/docs/tree', CONFIG.web)
  url.searchParams.set('locale', locale)
  const response = await apiBridge(new Request(url), {})
  if (!response.ok) throw new Error('Failed to read the public handbook')
  const { items } = (await response.json()) as { items: DocItem[] }
  const paths = new Set(filesFor(locale).keys())
  for (const item of items) {
    if (isPage(item)) paths.add(item.path)
  }
  return [...paths].map((slug) => ({ path: slug ? `${base}/${slug}` : base }))
}
