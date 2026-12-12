import type { PluginSlug } from '@/site/plugins/slugs'

import type { PluginPageContent } from '../types'

import { BLOG_PAGE } from './blog'
import { FORUM_PAGE } from './forum'

/** Each plugin page's copy, fragments and collages; English only, like the page. */
export const PLUGIN_PAGE_CONTENT: Record<PluginSlug, PluginPageContent> = {
  blog: BLOG_PAGE,
  forum: FORUM_PAGE,
}
