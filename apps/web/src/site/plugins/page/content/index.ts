import { useTranslations } from 'use-intl'

import type { PluginSlug } from '@/site/plugins/slugs'

import type { PluginPageContent } from '../types'

import { blogPage } from './blog'
import { forumPage } from './forum'

const PAGES = { blog: blogPage, forum: forumPage }

/** A plugin page's copy, fragments and collages, in the visitor's language. */
export const usePluginPageContent = (slug: PluginSlug): PluginPageContent => {
  const t = useTranslations(`site.plugins.${slug}`)

  return PAGES[slug](t)
}
