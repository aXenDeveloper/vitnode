import { createFileRoute } from '@tanstack/react-router'
import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { loadMessages } from '@/site/marketing/messages'
import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
} from '@/site/marketing/metadata'
import {
  PLUGINS_CRUMB_NAMESPACES,
  PluginsBreadcrumb,
} from '@/site/plugins/breadcrumb'
import hubCss from '@/site/plugins/hub/hub.css?url'
import { PLUGINS_PAGE_NAMESPACES } from '@/site/plugins/namespaces'
import { PluginsPage } from '@/site/plugins/plugins-page'

const PluginsRoute = () => (
  <RouteMessages namespaces={PLUGINS_PAGE_NAMESPACES}>
    <PluginsPage />
  </RouteMessages>
)

export const Route = createFileRoute('/_main/plugins/')({
  loader: async ({ context }) => {
    const [text] = await Promise.all([
      loadMarketingPageText(context, 'plugins'),
      loadMessages(context, PLUGINS_PAGE_NAMESPACES),
      loadMessages(context, PLUGINS_CRUMB_NAMESPACES),
    ])

    return { text }
  },
  head: ({ loaderData }) =>
    marketingHead(MARKETING_PAGES.plugins, loaderData?.text, hubCss),
  staticData: { breadcrumb: <PluginsBreadcrumb /> },
  component: PluginsRoute,
})
