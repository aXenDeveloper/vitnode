import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { findPluginEntry } from './catalog'

export const PluginsBreadcrumb = () => (
  <RouteMessages>
    <span>Plugins</span>
  </RouteMessages>
)

export const PluginBreadcrumb = ({
  params,
}: {
  params: Readonly<Record<string, string>>
}) => {
  const plugin = params.slug ? findPluginEntry(params.slug) : undefined

  return (
    <RouteMessages>
      <span>{plugin?.name ?? 'Plugin'}</span>
    </RouteMessages>
  )
}
