import { createFileRoute } from '@tanstack/react-router'

import { readDocsAsset } from '@/docs/assets.server'
import { collectDocsText } from '@/docs/collect-text'
import {
  DOCS_TEXT_CACHE_HEADERS,
  memoizeDocsText,
} from '@/docs/text-cache.server'

const readFullText = memoizeDocsText(async () => {
  const { source, getLLMText } = await import('@/docs/source.server')
  return collectDocsText(source.getPages(), getLLMText)
})

export const Route = createFileRoute('/llms-full.txt')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const asset = await readDocsAsset(request.url, '/llms-full.txt')
        if (asset) return asset

        return new Response(await readFullText(), {
          headers: {
            ...DOCS_TEXT_CACHE_HEADERS,
            'content-type': 'text/plain; charset=utf-8',
          },
        })
      },
    },
  },
})
