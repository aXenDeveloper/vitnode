import { redirect } from '@tanstack/react-router'
import { fileDocsRoutes } from '@vitnode/docs/files/routes'

import { movedDocsPath } from './redirects'
import { DOCS_STALE_TIME } from './shared'
import { getDocsPage } from './transport'

export const docsRoutes = fileDocsRoutes({
  collection: async () => await import('./source'),
  index: 'dev',
  moved: movedDocsPath,
  page: async (slug) => await getDocsPage({ data: slug }),
  preload: async ({ docs }, path) =>
    await docs.client().getPage(path)?.preload(),
  redirect: (slug) => {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      params: { _splat: slug },
      statusCode: 301,
      to: '/docs/$',
    })
  },
  staleTime: DOCS_STALE_TIME,
})
