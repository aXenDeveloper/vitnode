import { createFileRoute } from '@tanstack/react-router'
import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { loadMessages } from '@/site/marketing/messages'
import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
} from '@/site/marketing/metadata'
import {
  SOLUTIONS_CRUMB_NAMESPACES,
  SolutionsBreadcrumb,
} from '@/site/solutions/breadcrumb'
import { SOLUTIONS_NAMESPACES } from '@/site/solutions/namespaces'
import { Stories } from '@/site/solutions/stories'
import css from '@/site/solutions/stories/stories.css?url'

const SolutionsRoute = () => (
  <RouteMessages namespaces={SOLUTIONS_NAMESPACES}>
    <Stories />
  </RouteMessages>
)

export const Route = createFileRoute('/_main/solutions/')({
  loader: async ({ context }) => {
    const [text] = await Promise.all([
      loadMarketingPageText(context, 'solutions'),
      loadMessages(context, SOLUTIONS_NAMESPACES),
      loadMessages(context, SOLUTIONS_CRUMB_NAMESPACES),
    ])

    return { text }
  },
  head: ({ loaderData }) =>
    marketingHead(MARKETING_PAGES.solutions, loaderData?.text, css),
  staticData: { breadcrumb: <SolutionsBreadcrumb /> },
  component: SolutionsRoute,
})
