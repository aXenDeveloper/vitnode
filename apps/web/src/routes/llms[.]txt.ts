import { createFileRoute } from '@tanstack/react-router'

import {
  DOCS_TEXT_CACHE_HEADERS,
  memoizeDocsText,
} from '@/docs/text-cache.server'

const readIndex = memoizeDocsText(async () => {
  const [{ llms }, { source }] = await Promise.all([
    import('fumadocs-core/source'),
    import('@/docs/source.server'),
  ])
  return llms(source).index()
})

export const Route = createFileRoute('/llms.txt')({
  server: {
    handlers: {
      GET: async () =>
        new Response(await readIndex(), {
          headers: {
            ...DOCS_TEXT_CACHE_HEADERS,
            'content-type': 'text/plain; charset=utf-8',
          },
        }),
    },
  },
})
