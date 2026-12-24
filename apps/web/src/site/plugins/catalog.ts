import type { Icon as PhosphorIcon } from '@phosphor-icons/react'

import { ChatsIcon, PencilLineIcon } from '@phosphor-icons/react/ssr'

import type { ScreenKey } from '@/site/marketing/screens'

import type { PluginSlug } from './slugs'

import { PLUGIN_PAGES, PLUGIN_SLUGS } from './slugs'

export interface PluginEntry {
  Icon: PhosphorIcon
  /** Where this plugin runs on vitnode.com itself. */
  live: string
  name: string
  /** The capture that stands for the plugin on the home page. */
  screen: ScreenKey
  slug: PluginSlug
}

const PLUGIN_CATALOG = {
  blog: {
    Icon: PencilLineIcon,
    live: '/blog',
    ...PLUGIN_PAGES.blog,
    screen: 'blogIndex',
  },
  forum: {
    Icon: ChatsIcon,
    live: '/forum',
    ...PLUGIN_PAGES.forum,
    screen: 'forumFeed',
  },
} satisfies Record<PluginSlug, Omit<PluginEntry, 'slug'>>

export const pluginEntry = (slug: PluginSlug): PluginEntry => ({
  slug,
  ...PLUGIN_CATALOG[slug],
})

export const PLUGINS = PLUGIN_SLUGS.map(pluginEntry)
