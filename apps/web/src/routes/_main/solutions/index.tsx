import { createFileRoute } from '@tanstack/react-router'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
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
  head: ({ loaderData }) => {
    const head = marketingHead(MARKETING_PAGES.solutions, loaderData?.text)
    return {
      ...head,
      links: [
        ...head.links,
        { href: withoutHmrTimestamp(css), rel: 'stylesheet' },
      ],
    }
  },
  staticData: { breadcrumb: <SolutionsBreadcrumb /> },
  component: Stories,
})
