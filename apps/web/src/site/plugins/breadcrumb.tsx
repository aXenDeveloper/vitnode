import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { useTranslations } from 'use-intl'

import { findPluginEntry } from './catalog'

/** What both crumbs read; their routes' loaders warm the same set. */
export const PLUGINS_CRUMB_NAMESPACES = ['site.menu'] as const

const PluginsCrumb = () => (
  <span>{useTranslations('site.menu')('plugins')}</span>
)

export const PluginsBreadcrumb = () => (
  <RouteMessages namespaces={PLUGINS_CRUMB_NAMESPACES}>
    <PluginsCrumb />
  </RouteMessages>
)

export const PluginBreadcrumb = ({
  params,
}: {
  params: Readonly<Record<string, string>>
}) => {
  const plugin = params.slug ? findPluginEntry(params.slug) : undefined

  return plugin ? <span>{plugin.name}</span> : <PluginsBreadcrumb />
}
