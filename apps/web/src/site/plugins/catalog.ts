import type { LucideIcon } from 'lucide-react'

import {
  FileText,
  FolderTree,
  LayoutDashboard,
  MessageSquareText,
  MessagesSquare,
  Newspaper,
  PenLine,
  SquarePen,
} from 'lucide-react'

import type { ScreenKey } from '@/site/marketing/screens'

import type { PluginSlug } from './slugs'

import { PLUGIN_SLUGS } from './slugs'

/** The same four keys for every plugin, so one set of copy keys fits them all. */
export type PluginViewKey = 'admin' | 'extra' | 'list' | 'page'

export interface PluginView {
  Icon: LucideIcon
  key: PluginViewKey
  screen: ScreenKey
}

export interface PluginEntry {
  Icon: LucideIcon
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
    Icon: PenLine,
    live: '/blog',
    meta: 'plugin_blog',
    name: 'Blog',
    views: [
      { Icon: Newspaper, key: 'list', screen: 'blogIndex' },
      { Icon: FileText, key: 'page', screen: 'blogPost' },
      { Icon: LayoutDashboard, key: 'admin', screen: 'adminArticles' },
      { Icon: SquarePen, key: 'extra', screen: 'contentEditor' },
    ],
  },
  forum: {
    Icon: MessagesSquare,
    live: '/forum',
    meta: 'plugin_forum',
    name: 'Forum',
    views: [
      { Icon: MessagesSquare, key: 'list', screen: 'forumFeed' },
      { Icon: MessageSquareText, key: 'page', screen: 'forumTopic' },
      { Icon: LayoutDashboard, key: 'admin', screen: 'adminForums' },
      { Icon: FolderTree, key: 'extra', screen: 'forumPage' },
    ],
  },
} satisfies Record<PluginSlug, Omit<PluginEntry, 'slug'>>

const isPluginSlug = (slug: string): slug is PluginSlug =>
  Object.hasOwn(PLUGIN_CATALOG, slug)

export const pluginEntry = (slug: PluginSlug): PluginEntry => ({
  slug,
  ...PLUGIN_CATALOG[slug],
})

export const findPluginEntry = (slug: string): PluginEntry | undefined =>
  isPluginSlug(slug) ? pluginEntry(slug) : undefined

export const PLUGINS = PLUGIN_SLUGS.map(pluginEntry)
