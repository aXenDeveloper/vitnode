import { createFileRoute } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { HomeRouteContent } from '@/site/home/home-content'
import { HOME_NAMESPACES } from '@/site/home/namespaces'
import css from '@/site/home/styles/home.css?url'
import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
} from '@/site/marketing/metadata'

export const Route = createFileRoute('/_main/')({
  loader: async ({ context }) => {
    const [, text] = await Promise.all([
      context.queryClient.query({
        ...intlQueryOptions({
          locale: context.locale,
          namespaces: HOME_NAMESPACES,
        }),
        staleTime: 'static',
      }),
      loadMarketingPageText(context, 'home'),
    ])

    return { text }
  },
  head: ({ loaderData }) => {
    const head = marketingHead(MARKETING_PAGES.home, loaderData?.text)

    return {
      ...head,
      links: [
        ...head.links,
        { href: withoutHmrTimestamp(css), rel: 'stylesheet' },
      ],
    }
  },
  component: HomeRouteContent,
})
