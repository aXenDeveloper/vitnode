import { redirect } from '@tanstack/react-router'
import { fileDocsRoutes } from '@vitnode/docs/files/routes'

import { movedDocsPath } from './redirects'
import { DOCS_STALE_TIME } from './shared'
import { getDocsPage } from './transport'

export const docsRoutes = fileDocsRoutes({
  collection: () => import('./source'),
  index: 'dev',
  moved: movedDocsPath,
  page: (slug) => getDocsPage({ data: slug }),
  preload: ({ docs }, path) => docs.client().getPage(path)?.preload(),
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
