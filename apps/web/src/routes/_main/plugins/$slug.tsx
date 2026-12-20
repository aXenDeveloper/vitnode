import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { loadMessages } from '@/site/marketing/messages'
import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
  stylesheetLink,
} from '@/site/marketing/metadata'
import { PluginBreadcrumb } from '@/site/plugins/breadcrumb'
import { pluginEntry } from '@/site/plugins/catalog'
import { pluginPageNamespaces } from '@/site/plugins/namespaces'
import pluginPageCss from '@/site/plugins/page/plugin-page.css?url'
import { PluginPage } from '@/site/plugins/plugin-page'
import { findPluginPage } from '@/site/plugins/slugs'

const PluginRoute = () => {
  const { slug } = Route.useLoaderData()

  return (
    <RouteMessages namespaces={pluginPageNamespaces(slug)}>
      {/* A new slug is a new page: no picked pill or language carries over. */}
      <PluginPage key={slug} plugin={pluginEntry(slug)} />
    </RouteMessages>
  )
}

export const Route = createFileRoute('/_main/plugins/$slug')({
  loader: async ({ context, params }) => {
    if (params.slug === 'forums') {
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        params: { slug: 'forum' },
        statusCode: 301,
        to: '/plugins/$slug',
      })
    }
    const plugin = findPluginPage(params.slug)

    // oxlint-disable-next-line typescript/only-throw-error
    if (!plugin) throw notFound()

    const [text] = await Promise.all([
      loadMarketingPageText(context, plugin.meta),
      loadMessages(context, pluginPageNamespaces(plugin.slug)),
    ])

    return { meta: plugin.meta, slug: plugin.slug, text }
  },
  head: ({ loaderData }) =>
    loaderData
      ? marketingHead(
          MARKETING_PAGES[loaderData.meta],
          loaderData.text,
          pluginPageCss,
        )
      : { links: [stylesheetLink(pluginPageCss)] },
  staticData: { breadcrumb: PluginBreadcrumb },
  component: PluginRoute,
})
