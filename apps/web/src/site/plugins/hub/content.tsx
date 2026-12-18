// The data of the /plugins hub; its words are `site.plugins.hub`.
// Every claim in them was checked against the code: the CLI in packages/api/scripts/cli,
// create-vitnode-app, plugins/blog/src and apps/web/content/docs.
import type { PhosphorIcon } from '@vitnode/core/components/ui/phosphor'

import { BriefcaseIcon } from '@vitnode/core/icons/briefcase'
import { CalendarDotsIcon } from '@vitnode/core/icons/calendar-dots'
import { CheckSquareIcon } from '@vitnode/core/icons/check-square'
import { LayoutIcon } from '@vitnode/core/icons/layout'
import { ListChecksIcon } from '@vitnode/core/icons/list-checks'
import { SquaresFourIcon } from '@vitnode/core/icons/squares-four'
import { UsersIcon } from '@vitnode/core/icons/users'

import type { ScreenKey } from '@/site/marketing/screens'
import type { PackageManager } from '@/site/marketing/use-package-manager'

import type { PluginSlug } from '../slugs'
import type { Spot } from './hub-window'

export const ADD_VERB: Record<PackageManager, string> = {
  bun: 'bun add',
  npm: 'npm install',
  pnpm: 'pnpm add',
}

/** The command that installs an official plugin, as its guide's first step has it. */
export const addCommand = (manager: PackageManager, plugin: PluginSlug) =>
  `${ADD_VERB[manager]} @vitnode/${plugin}@canary`

/** The plugin generator, as `/docs/guides/first-plugin` writes it. */
export const makeCommand = (manager: PackageManager, name: string) =>
  manager === 'npm'
    ? `npm create vitnode-app@canary ${name} -- --plugin`
    : `${manager} create vitnode-app@canary ${name} --plugin`

const READ_AND_CHECK =
  'Use https://vitnode.com/llms-full.txt and finish with vitnode doctor.'

export type IdeaKey = 'changelog' | 'events' | 'jobs' | 'voting'

export interface Idea {
  Icon: PhosphorIcon
  key: IdeaKey
  /** The plugin's package name, for the generator. */
  name: string
  /** Its public address, after the domain. */
  path: string
  /** In English in every locale, just like the agent setup instructions. */
  prompt: string
}

/**
 * Four plugins nobody has built yet, as prompts to copy. They are examples, not packages.
 * Their names and admin screens are `site.plugins.hub.ideas.<key>`.
 */
export const IDEAS: readonly Idea[] = [
  {
    Icon: CheckSquareIcon,
    key: 'voting',
    name: 'feature-voting',
    path: '/ideas',
    prompt: `Create a feature-voting plugin in this VitNode app. Signed-in members submit ideas and upvote them, and anyone can filter the list by Planned, In progress or Shipped. Moderators change the status from the admin panel. ${READ_AND_CHECK}`,
  },
  {
    Icon: CalendarDotsIcon,
    key: 'events',
    name: 'events',
    path: '/events',
    prompt: `Create an events plugin in this VitNode app. Staff post meetups with a date, a place and a number of seats, and signed-in members press Going to take one. Each event page shows who is going. ${READ_AND_CHECK}`,
  },
  {
    Icon: BriefcaseIcon,
    key: 'jobs',
    name: 'job-board',
    path: '/jobs',
    prompt: `Create a job board plugin in this VitNode app. Members post open roles, moderators approve each one in the admin panel before it goes live, and members can save the ones they like. ${READ_AND_CHECK}`,
  },
  {
    Icon: ListChecksIcon,
    key: 'changelog',
    name: 'changelog',
    path: '/changelog',
    prompt: `Create a changelog plugin in this VitNode app. Staff publish release notes with a version tag, members react to them, and followers get a notification for each new release. ${READ_AND_CHECK}`,
  },
]

export interface WhatPart {
  Icon: PhosphorIcon
  key: 'pages' | 'profiles' | 'publishing'
  screen: ScreenKey
  spot: Spot
}

/** What a plugin brings; the words are `site.plugins.hub.what.parts.<key>`. */
export const WHAT_PARTS: readonly WhatPart[] = [
  {
    Icon: LayoutIcon,
    key: 'pages',
    screen: 'blogIndex',
    spot: { b: 91, l: 28.2, r: 64, t: 1.4 },
  },
  {
    Icon: SquaresFourIcon,
    key: 'publishing',
    screen: 'adminArticles',
    spot: { b: 21, l: 0.8, r: 80.6, t: 49.5 },
  },
  {
    Icon: UsersIcon,
    key: 'profiles',
    screen: 'profile',
    spot: { b: 46, l: 1, r: 1, t: 33.5 },
  },
]
