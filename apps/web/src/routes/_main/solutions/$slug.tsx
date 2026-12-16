import { createFileRoute, notFound } from '@tanstack/react-router'
import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { loadMessages } from '@/site/marketing/messages'
import { marketingHead } from '@/site/marketing/metadata'
import {
  SOLUTION_CRUMB_NAMESPACES,
  SolutionBreadcrumb,
} from '@/site/solutions/breadcrumb'
import { isSolutionSlug } from '@/site/solutions/catalog'
import { loadSolutionPage } from '@/site/solutions/metadata'
import { solutionNamespaces } from '@/site/solutions/namespaces'
import { Story } from '@/site/solutions/story/story'
import css from '@/site/solutions/story/style.css?url'

const SolutionRoute = () => {
  const { slug } = Route.useLoaderData()

  return (
    <RouteMessages namespaces={solutionNamespaces(slug)}>
      <Story id={slug} key={slug} />
    </RouteMessages>
  )
}

export const Route = createFileRoute('/_main/solutions/$slug')({
  loader: async ({ context, params }) => {
    const { slug } = params
    // oxlint-disable-next-line typescript/only-throw-error
    if (!isSolutionSlug(slug)) throw notFound()

    const [page] = await Promise.all([
      loadSolutionPage(context, slug),
      loadMessages(context, solutionNamespaces(slug)),
      loadMessages(context, SOLUTION_CRUMB_NAMESPACES),
    ])

    return { ...page, slug }
  },
  head: ({ loaderData }) =>
    loaderData ? marketingHead(loaderData.meta, loaderData.text, css) : {},
  staticData: { breadcrumb: SolutionBreadcrumb },
  component: SolutionRoute,
})
