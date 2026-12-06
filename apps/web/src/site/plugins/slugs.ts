/** The plugins with a page of their own, in the order visitors read them. */
export const PLUGIN_SLUGS = ['forum', 'blog'] as const

export type PluginSlug = (typeof PLUGIN_SLUGS)[number]

export const pluginPath = (slug: string) => `/plugins/${slug}`
