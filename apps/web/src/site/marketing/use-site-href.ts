import { localizeHref, useLocale } from '@vitnode/core/tanstack/i18n'

/**
 * An `href` in the visitor's language. Docs are English-only, so theirs stay
 * without a locale prefix, like an anchor on this page or another site.
 */
export const useSiteHref = () => {
  const locale = useLocale()

  return (href: string) =>
    href.startsWith('/') && !href.startsWith('/docs')
      ? localizeHref(href, locale)
      : href
}
