import type { PluginSlug } from './slugs'

/** What a plugin's page reads: its route warms them and wraps the page in them. */
export const pluginPageNamespaces = (slug: PluginSlug): readonly string[] => [
  'core.global',
  'site.home.cta',
  'site.home.hero',
  'site.home.pet',
  'site.plugins.hub.builder',
  'site.plugins.page',
  'site.scenes',
  'site.screens',
  'site.solutions.story',
  `site.plugins.${slug}`,
]

/** What the page reads: its route warms them and wraps the page in them. */
export const PLUGINS_PAGE_NAMESPACES = [
  'core.global',
  'site.home.hero',
  'site.home.shelf',
  'site.home.cta',
  'site.home.pet',
  'site.plugins.hub',
  'site.scenes',
  'site.screens',
] as const
