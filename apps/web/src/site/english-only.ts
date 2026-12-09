/**
 * Marketing sections written in English only. Like docs, their pages are
 * prerendered and listed once, without a locale prefix, and `/pl/...`
 * redirects to them, so no Polish URL serves English copy under
 * `hreflang="pl"`. No imports: route heads and the server entry both read it.
 */
const ENGLISH_ONLY_SECTIONS = ['/plugins', '/solutions']

const inSection = (pathname: string, section: string) =>
  pathname === section || pathname.startsWith(`${section}/`)

/** Whether an unprefixed marketing path is English-only. */
export const isEnglishOnlyPath = (pathname: string): boolean =>
  ENGLISH_ONLY_SECTIONS.some((section) => inSection(pathname, section))

/**
 * The unprefixed target of a locale-prefixed English-only marketing URL
 * (`/pl/solutions/...`), or `undefined` for any other path.
 */
export const unprefixedEnglishOnlyPath = (
  pathname: string,
  localePrefixes: readonly string[],
): string | undefined => {
  const locale = localePrefixes.find((code) =>
    ENGLISH_ONLY_SECTIONS.some((section) =>
      inSection(pathname, `/${code}${section}`),
    ),
  )

  return locale === undefined ? undefined : pathname.slice(locale.length + 1)
}
