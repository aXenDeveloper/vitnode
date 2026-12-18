import type { Icon as PhosphorIcon } from '@phosphor-icons/react'

import {
  ChatsIcon,
  ChatTextIcon,
  FileTextIcon,
  NewspaperIcon,
  NotePencilIcon,
  PencilLineIcon,
  SquaresFourIcon,
  TreeStructureIcon,
} from '@phosphor-icons/react/ssr'

import type { ScreenKey } from '@/site/marketing/screens'

import type { PluginSlug } from './slugs'

import { PLUGIN_PAGES, PLUGIN_SLUGS } from './slugs'

/** The same four keys for every plugin, so one set of copy keys fits them all. */
export type PluginViewKey = 'admin' | 'extra' | 'list' | 'page'

export interface PluginView {
  Icon: PhosphorIcon
  key: PluginViewKey
  screen: ScreenKey
}

export interface PluginEntry {
  Icon: PhosphorIcon
  /** Where this plugin runs on vitnode.com itself. */
  live: string
  /** The key under `site.meta` and in `MARKETING_PAGES`. */
  meta: 'plugin_blog' | 'plugin_forum'
  name: string
  slug: PluginSlug
  /** The home page shows the first three; the plugin's own page shows all. */
  views: readonly PluginView[]
}

export const HOME_VIEW_COUNT = 3

const PLUGIN_CATALOG = {
  blog: {
    Icon: PencilLineIcon,
    live: '/blog',
    ...PLUGIN_PAGES.blog,
    views: [
      { Icon: NewspaperIcon, key: 'list', screen: 'blogIndex' },
      { Icon: FileTextIcon, key: 'page', screen: 'blogPost' },
      { Icon: SquaresFourIcon, key: 'admin', screen: 'adminArticles' },
      { Icon: NotePencilIcon, key: 'extra', screen: 'contentEditor' },
    ],
  },
  forum: {
    Icon: ChatsIcon,
    live: '/forum',
    ...PLUGIN_PAGES.forum,
    views: [
      { Icon: ChatsIcon, key: 'list', screen: 'forumFeed' },
      { Icon: ChatTextIcon, key: 'page', screen: 'forumTopic' },
      { Icon: SquaresFourIcon, key: 'admin', screen: 'adminForums' },
      { Icon: TreeStructureIcon, key: 'extra', screen: 'forumPage' },
    ],
  },
} satisfies Record<PluginSlug, Omit<PluginEntry, 'slug'>>

export const pluginEntry = (slug: PluginSlug): PluginEntry => ({
  slug,
  ...PLUGIN_CATALOG[slug],
})

export const PLUGINS = PLUGIN_SLUGS.map(pluginEntry)
