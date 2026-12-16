import type { QueryClient } from '@tanstack/react-query'
import type { useTranslations } from 'use-intl'

import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'
import { createTranslator } from 'use-intl'

/** What `useTranslations` returns, for copy built outside a component. */
export type Translator = ReturnType<typeof useTranslations>

export interface MessagesContext {
  locale: string
  queryClient: QueryClient
}

/**
 * Warms one set of message namespaces in a route's loader, so a
 * `RouteMessages` with the same set never suspends, and returns the messages.
 */
export const loadMessages = async (
  { locale, queryClient }: MessagesContext,
  namespaces: readonly string[],
) => {
  const { messages } = await queryClient.query({
    ...intlQueryOptions({ locale, namespaces }),
    staleTime: 'static',
  })

  return messages
}

/** Translates the `site.*` messages of `namespaces` outside a component. */
export const loadSiteTranslator = async (
  context: MessagesContext,
  namespaces: readonly string[],
): Promise<Translator> =>
  // The messages load at run time, so their keys and values have no types; the
  // hook's translator is the same function with those left open.
  createTranslator({
    locale: context.locale,
    messages: await loadMessages(context, namespaces),
    namespace: 'site',
  }) as unknown as Translator
