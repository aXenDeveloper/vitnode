import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@vitnode/core/tanstack/metadata'
import { Suspense } from 'react'

import { DocsError, DocsNotFound } from '@/docs/error-views'
import { DocsPageContent } from '@/docs/page-content'
import { DocsPagePendingSkeleton } from '@/docs/pending'
import { docsRoutes } from '@/docs/routes'
import { docsSectionOgCategory } from '@/docs/section'
import { docsStructuredDataScript } from '@/docs/structured-data'

export const Route = createFileRoute('/_docs/docs/$')({
  ...docsRoutes.article,
  head: ({ loaderData }) => ({
    ...pageHead({
      canonical: loaderData?.url,
      description: loaderData?.description,
      locale: 'en',
      openGraph: {
        description: loaderData?.description,
        imageCategory: docsSectionOgCategory(loaderData?.section),
        imageTheme: 'light',
        title: loaderData?.metaTitle,
        type: 'article',
      },
      robots: loaderData ? 'index, follow' : 'noindex, nofollow',
      title: loaderData?.metaTitle,
    }),
    scripts: loaderData ? [docsStructuredDataScript(loaderData)] : [],
  }),
  component: DocsRoute,
  errorComponent: DocsError,
  notFoundComponent: DocsNotFound,
  pendingComponent: DocsPagePendingSkeleton,
})

function DocsRoute() {
  return (
    <Suspense fallback={<DocsPagePendingSkeleton />}>
      <DocsPageContent {...Route.useLoaderData()} />
    </Suspense>
  )
}
