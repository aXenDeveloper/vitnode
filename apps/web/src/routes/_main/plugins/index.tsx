import { createFileRoute } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { ENGLISH_PAGE_LOCALE, EnglishPage } from '@/site/marketing/english-page'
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

const PluginsRoute = () => (
  <EnglishPage namespaces={PLUGINS_PAGE_NAMESPACES}>
    <PluginsPage />
  </EnglishPage>
)

export const Route = createFileRoute('/_main/plugins/')({
  // English only: `/pl/plugins` reached by a client-side link still reads English.
  loader: async ({ context }) => {
    const [, text] = await Promise.all([
      context.queryClient.query({
        ...intlQueryOptions({
          locale: ENGLISH_PAGE_LOCALE,
          namespaces: PLUGINS_PAGE_NAMESPACES,
        }),
        staleTime: 'static',
      }),
      loadMarketingPageText(
        { ...context, locale: ENGLISH_PAGE_LOCALE },
        'plugins',
      ),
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
  component: PluginsRoute,
})
