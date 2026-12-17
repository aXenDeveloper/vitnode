import { createFileRoute } from '@tanstack/react-router'

import { readDocsAsset } from '@/docs/assets.server'
import {
  DOCS_TEXT_CACHE_HEADERS,
  getLLMText,
  memoizeDocsText,
  source,
} from '@/docs/source.server'

const readFullText = memoizeDocsText(async () => {
  const pages: string[] = []
  for (const page of source.getPages()) pages.push(await getLLMText(page))

  return pages.join('\n\n')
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
