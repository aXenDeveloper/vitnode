const MOVED_SECTIONS: readonly (readonly [string, string])[] = [
  ['dev/content-engine', 'content-engine'],
]

const RENAMED_PAGES: Readonly<Record<string, string>> = {
  'content-engine/content-delivery-and-seo': 'content-engine/public-pages',
  'content-engine/database-and-migrations': 'content-engine/database',
  'content-engine/defining-a-content-type':
    'content-engine/create-a-content-type',
  'content-engine/plugin-registration': 'content-engine/plugin-files',
  'content-engine/production-and-security': 'content-engine/production',
  'content-engine/public-api-and-caching': 'content-engine/public-api',
  'content-engine/publication-and-editorial': 'content-engine/editorial',
  'content-engine/relations-and-advanced-modeling': 'content-engine/relations',
  'content-engine/services-and-api': 'content-engine/services',
  'dev/data-loading': 'dev/cache/app',
  'dev/header-buttons': 'ui/site/header-buttons',
  'dev/mobile-navigation': 'ui/site/mobile-navigation',
  'dev/navigation': 'ui/site/navigation',
  'dev/navigation-admincp': 'ui/site/navigation-admincp',
  'dev/navigation-items': 'ui/site/navigation-items',
  'dev/plugins': 'dev/plugins/build',
  'dev/plugins/admin-page': 'dev/plugins/admin',
  'dev/plugins/breadcrumbs': 'dev/routing/breadcrumbs',
  'dev/plugins/dashboard-widgets': 'dev/plugins/admin/dashboard-widgets',
  'dev/plugins/layouts-and-pages': 'dev/routing/layouts',
  'dev/plugins/navigation': 'ui/site/navigation',
  'dev/plugins/route-manifest': 'dev/routing/route-module',
  'dev/plugins/routes': 'dev/routing',
  'dev/routing/loading-states': 'dev/routing/loading',
  'dev/routing/metadata': 'dev/seo/page-metadata',
  'dev/social-images': 'dev/seo/social-images',
  'dev/tanstack': 'dev/routing',
  'dev/tanstack/admin': 'dev/plugins/admin',
  'dev/tanstack/data-loading': 'dev/cache/app',
  'dev/tanstack/initial-bundle': 'dev/performance',
  'dev/tanstack/navigation': 'dev/routing/navigation',
  'dev/tanstack/plugin': 'dev/plugins/create',
  'dev/working-with-users/profile-blocks': 'ui/site/profile-blocks',
  'dev/working-with-users/profile-menu': 'ui/site/profile-menu',
  'dev/working-with-users/profile-tabs': 'ui/site/profile-tabs',
  'guides/first-plugin': 'dev/plugins/create',
  'guides/users/edit-role': 'guides/users/create-role',
  'ui/card-patterns': 'ui/card',
  'ui/editor-images': 'ui/editor',
  'ui/frame': 'ui/card',
}

export const movedDocsPath = (splat: string): string | undefined => {
  const path = splat.replace(/^\/+|\/+$/g, '')
  const section = MOVED_SECTIONS.find(
    ([from]) => path === from || path.startsWith(`${from}/`),
  )
  const moved = section ? `${section[1]}${path.slice(section[0].length)}` : path
  const renamed = RENAMED_PAGES[moved] ?? moved

  return renamed === path ? undefined : renamed
}

/**
 * The unprefixed target of a locale-prefixed docs URL (`/pl/docs/...`), since
 * docs are English-only. HTML pages also resolve `movedDocsPath` in the same
 * hop; `.md` URLs leave that to their own route. `undefined` for other paths.
 */
export const unprefixedDocsPath = (
  pathname: string,
  localePrefixes: readonly string[],
): string | undefined => {
  const locale = localePrefixes.find(
    (code) =>
      pathname === `/${code}/docs` || pathname.startsWith(`/${code}/docs/`),
  )
  if (locale === undefined) return undefined

  const path = pathname.slice(locale.length + 1)
  if (path.endsWith('.md')) return path

  const splat = path.slice('/docs'.length)
  const moved = movedDocsPath(splat)

  return moved === undefined ? path : `/docs/${moved}`
}
