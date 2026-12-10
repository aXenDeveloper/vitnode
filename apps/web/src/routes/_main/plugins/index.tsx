import { createFileRoute } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
} from '@/site/marketing/metadata'
import { PluginsBreadcrumb } from '@/site/plugins/breadcrumb'
import hubCss from '@/site/plugins/hub/hub.css?url'
import {
  PLUGINS_PAGE_NAMESPACES,
  PluginsPage,
} from '@/site/plugins/plugins-page'

export const Route = createFileRoute('/_main/plugins/')({
  loader: async ({ context }) => {
    const [, text] = await Promise.all([
      context.queryClient.query({
        ...intlQueryOptions({
          locale: context.locale,
          namespaces: PLUGINS_PAGE_NAMESPACES,
        }),
        staleTime: 'static',
      }),
      loadMarketingPageText(context, 'plugins'),
    ])

    return { text }
  },
  head: ({ loaderData }) => {
    const head = marketingHead(MARKETING_PAGES.plugins, loaderData?.text)

    return {
      ...head,
      links: [
        ...head.links,
        { href: withoutHmrTimestamp(hubCss), rel: 'stylesheet' },
      ],
    }
  },
  staticData: { breadcrumb: <PluginsBreadcrumb /> },
  component: PluginsPage,
})
