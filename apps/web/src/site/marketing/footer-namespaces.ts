/**
 * Namespaces the site footer reads (its links and the ledge cat); the `_main`
 * layout loads them. Kept apart from the footer, which imports the router types
 * the layout's loader feeds.
 */
export const FOOTER_NAMESPACES = ['site.footer', 'site.home.pet'] as const
