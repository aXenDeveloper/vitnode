/** The plugins with a page of their own, in the order visitors read them. */
export const PLUGIN_SLUGS = ['forum', 'blog'] as const

export type PluginSlug = (typeof PLUGIN_SLUGS)[number]

export const pluginPath = (slug: string) => `/plugins/${slug}`

// Loaders and breadcrumbs need the name and metadata key without the view icons.
export const PLUGIN_PAGES = {
  blog: { meta: 'plugin_blog', name: 'Blog' },
  forum: { meta: 'plugin_forum', name: 'Forum' },
} as const satisfies Record<PluginSlug, { meta: string; name: string }>

export const findPluginPage = (slug: string) => {
  const match = PLUGIN_SLUGS.find((known) => known === slug)
  return match && { slug: match, ...PLUGIN_PAGES[match] }
}
