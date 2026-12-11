import { createFileRoute, notFound } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { ENGLISH_PAGE_LOCALE, EnglishPage } from '@/site/marketing/english-page'
import {
  loadMarketingPageText,
  MARKETING_PAGES,
  marketingHead,
} from '@/site/marketing/metadata'
import { PluginBreadcrumb } from '@/site/plugins/breadcrumb'
import { findPluginEntry, pluginEntry } from '@/site/plugins/catalog'
import pluginPageCss from '@/site/plugins/page/plugin-page.css?url'
import { PLUGIN_PAGE_NAMESPACES, PluginPage } from '@/site/plugins/plugin-page'

const PluginRoute = () => {
  const { slug } = Route.useLoaderData()

  return (
    <EnglishPage namespaces={PLUGIN_PAGE_NAMESPACES}>
      <PluginPage plugin={pluginEntry(slug)} />
    </EnglishPage>
  )
}

export const Route = createFileRoute('/_main/plugins/$slug')({
  loader: async ({ context, params }) => {
    const plugin = findPluginEntry(params.slug)

    // oxlint-disable-next-line typescript/only-throw-error
    if (!plugin) throw notFound()

    // English only: `/pl/plugins/forum` reached by a client-side link still reads English.
    const [, text] = await Promise.all([
      context.queryClient.query({
        ...intlQueryOptions({
          locale: ENGLISH_PAGE_LOCALE,
          namespaces: PLUGIN_PAGE_NAMESPACES,
        }),
        staleTime: 'static',
      }),
      loadMarketingPageText(
        { ...context, locale: ENGLISH_PAGE_LOCALE },
        plugin.meta,
      ),
    ])

    return { meta: plugin.meta, slug: plugin.slug, text }
  },
  head: ({ loaderData }) => {
    const stylesheet = {
      href: withoutHmrTimestamp(pluginPageCss),
      rel: 'stylesheet',
    }

    if (!loaderData) return { links: [stylesheet] }

    const head = marketingHead(
      MARKETING_PAGES[loaderData.meta],
      loaderData.text,
    )

    return { ...head, links: [...head.links, stylesheet] }
  },
  staticData: { breadcrumb: PluginBreadcrumb },
  component: PluginRoute,
})
