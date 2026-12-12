import { createFileRoute } from '@tanstack/react-router'

import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
} from '@/site/marketing/metadata'
import { SolutionsBreadcrumb } from '@/site/solutions/breadcrumb'
import { Stories } from '@/site/solutions/stories'
import css from '@/site/solutions/stories/stories.css?url'

export const Route = createFileRoute('/_main/solutions/')({
  loader: async ({ context }) => ({
    text: await loadMarketingPageText(context, 'solutions'),
  }),
  head: ({ loaderData }) =>
    marketingHead(MARKETING_PAGES.solutions, loaderData?.text, css),
  staticData: { breadcrumb: <SolutionsBreadcrumb /> },
  component: Stories,
})
