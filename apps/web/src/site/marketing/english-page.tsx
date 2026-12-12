import { useSuspenseQuery } from '@tanstack/react-query'
import { IntlProvider as CoreIntlProvider } from '@vitnode/core/lib/i18n/provider'
import { intlQueryOptions, useLocale } from '@vitnode/core/tanstack/i18n'
import { useLayoutEffect } from 'react'
import { IntlProvider } from 'use-intl'

import { vitNodeConfig } from '@/vitnode.config'

/**
 * The language of the English-only marketing sections (`@/site/english-only`).
 * Their loaders read messages in it whatever the URL says, so a client-side
 * visit to `/pl/plugins` (a full load redirects to `/plugins`) gets the same
 * English title, JSON-LD and copy as the page itself.
 */
export const ENGLISH_PAGE_LOCALE = 'en'

/**
 * Renders an English-only page in English under any locale: its strings come
 * from English messages, and `<html lang>` says `en` while it is on screen.
 * The header and footer around it keep the visitor's language. Warm
 * `intlQueryOptions({ locale: ENGLISH_PAGE_LOCALE, namespaces })` in the
 * route's loader so it never suspends.
 */
export const EnglishPage = ({
  children,
  namespaces,
}: {
  children: React.ReactNode
  /** Every namespace the page reads, the same list its loader warms. */
  namespaces: readonly string[]
}) => {
  const locale = useLocale()
  const { data } = useSuspenseQuery(
    intlQueryOptions({ locale: ENGLISH_PAGE_LOCALE, namespaces }),
  )
  const intl = {
    locale: ENGLISH_PAGE_LOCALE,
    messages: data.messages,
    timeZone: vitNodeConfig.i18n.timeZone,
  }

  // A layout effect, so on leaving the page it hands `lang` back before the
  // root writes the next page's value, never after it.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = ENGLISH_PAGE_LOCALE

    return () => {
      root.lang = locale
    }
  }, [locale])

  return (
    <IntlProvider {...intl}>
      <CoreIntlProvider {...intl}>{children}</CoreIntlProvider>
    </IntlProvider>
  )
}
