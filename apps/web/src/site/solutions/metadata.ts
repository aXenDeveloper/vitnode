import type { MessagesContext } from '@/site/marketing/messages'
import type {
  MarketingPageMeta,
  MarketingPageText,
} from '@/site/marketing/metadata'

import { loadSiteTranslator } from '@/site/marketing/messages'

import type { SolutionSlug } from './catalog'

import { solutionPath } from './catalog'

/** One solution page's head, in the visitor's language. */
export const loadSolutionPage = async (
  context: MessagesContext,
  slug: SolutionSlug,
): Promise<{ meta: MarketingPageMeta; text: MarketingPageText }> => {
  const t = await loadSiteTranslator(context, [
    'site.menu',
    'site.solutions.meta',
    'site.solutions.names',
  ])
  const name = t(`solutions.names.${slug}`)
  const description = t(`solutions.meta.descriptions.${slug}`)
  const title = t('solutions.meta.title', { name })
  const path = solutionPath(slug)

  return {
    meta: { breadcrumbs: ['/solutions', path], description, path, title },
    text: {
      breadcrumbs: [t('menu.home'), t('menu.solutions'), name],
      description,
      locale: context.locale,
      title,
    },
  }
}
