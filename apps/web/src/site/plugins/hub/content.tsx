// The words and data of the /plugins hub. The page is English-only (see
// `@/site/english-only`), so the copy lives here instead of in locale files.
// Every claim was checked against the code: the CLI in packages/api/scripts/cli,
// create-vitnode-app, plugins/blog/src and apps/web/content/docs.
import type { LucideIcon } from 'lucide-react'

import {
  BriefcaseBusiness,
  CalendarDays,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  PanelsTopLeft,
  PenLine,
  UsersRound,
  Vote,
} from 'lucide-react'

import type { ScreenKey } from '@/site/marketing/screens'
import type { PackageManager } from '@/site/marketing/use-package-manager'

import type { Spot } from './hub-window'

/* ------------------------------------------------------------- Commands */

export type OfficialPlugin = 'blog' | 'forum'

const ADD_VERB: Record<PackageManager, string> = {
  bun: 'bun add',
  npm: 'npm install',
  pnpm: 'pnpm add',
}

/** The command that installs the given official plugins, as each guide's first step has it. */
export const addCommand = (
  manager: PackageManager,
  plugins: readonly OfficialPlugin[],
) =>
  `${ADD_VERB[manager]} ${plugins.map((plugin) => `@vitnode/${plugin}@canary`).join(' ')}`

/** The plugin generator, as `/docs/guides/first-plugin` writes it. */
export const makeCommand = (manager: PackageManager, name: string) =>
  manager === 'npm'
    ? `npm create vitnode-app@canary ${name} -- --plugin`
    : `${manager} create vitnode-app@canary ${name} --plugin`

/* ------------------------------------------------------ Official plugins */

export interface ShelfView {
  label: string
  screen: ScreenKey
}

export interface ShelfPlugin {
  /** What the plugin does with AI, in a few words. */
  ai: string
  Icon: LucideIcon
  link: string
  /** Where the plugin runs on vitnode.com itself. */
  live: string
  name: string
  slug: OfficialPlugin
  text: string
  /** Whole screens of the plugin: two public ones and the admin panel. */
  views: readonly ShelfView[]
}

export const SHELF_PLUGINS: readonly ShelfPlugin[] = [
  {
    ai: 'Reviews an article before it goes out and translates it',
    Icon: PenLine,
    link: 'See the blog plugin',
    live: '/blog',
    name: 'Blog',
    slug: 'blog',
    text: 'Articles with categories, several authors and comments. The writing is still up to you.',
    views: [
      { label: 'Front page', screen: 'blogIndex' },
      { label: 'Article', screen: 'blogPost' },
      { label: 'Admin panel', screen: 'adminArticles' },
    ],
  },
  {
    ai: 'Translates topics and replies for each reader',
    Icon: MessagesSquare,
    link: 'See the forum plugin',
    live: '/forum',
    name: 'Forum',
    slug: 'forum',
    text: 'Topics, replies, reactions and points in a tree of forums. Members answer each other, so you can stop being the help desk.',
    views: [
      { label: 'Feed', screen: 'forumFeed' },
      { label: 'Topic', screen: 'forumTopic' },
      { label: 'Admin panel', screen: 'adminForums' },
    ],
  },
]

/* -------------------------------------------------------- Build your own */

const READ_AND_CHECK =
  'Use https://vitnode.com/llms-full.txt and finish with vitnode doctor.'

export type IdeaKey = 'changelog' | 'events' | 'jobs' | 'voting'

export interface Idea {
  /** The two screens the plugin adds to the admin sidebar. */
  admin: readonly [string, string]
  Icon: LucideIcon
  key: IdeaKey
  label: string
  /** The plugin's package name, for the generator. */
  name: string
  /** Its public address, after the domain. */
  path: string
  prompt: string
}

/** Four plugins nobody has built yet, as prompts to copy. They are examples, not packages. */
export const IDEAS: readonly Idea[] = [
  {
    admin: ['Ideas', 'Statuses'],
    Icon: Vote,
    key: 'voting',
    label: 'Feature voting',
    name: 'feature-voting',
    path: '/ideas',
    prompt: `Create a feature-voting plugin in this VitNode app. Signed-in members submit ideas and upvote them, and anyone can filter the list by Planned, In progress or Shipped. Moderators change the status from the admin panel. ${READ_AND_CHECK}`,
  },
  {
    admin: ['Events', 'Attendees'],
    Icon: CalendarDays,
    key: 'events',
    label: 'Events & RSVP',
    name: 'events',
    path: '/events',
    prompt: `Create an events plugin in this VitNode app. Staff post meetups with a date, a place and a number of seats, and signed-in members press Going to take one. Each event page shows who is going. ${READ_AND_CHECK}`,
  },
  {
    admin: ['Openings', 'Waiting for review'],
    Icon: BriefcaseBusiness,
    key: 'jobs',
    label: 'Job board',
    name: 'job-board',
    path: '/jobs',
    prompt: `Create a job board plugin in this VitNode app. Members post open roles, moderators approve each one in the admin panel before it goes live, and members can save the ones they like. ${READ_AND_CHECK}`,
  },
  {
    admin: ['Releases', 'Followers'],
    Icon: ListChecks,
    key: 'changelog',
    label: 'Changelog',
    name: 'changelog',
    path: '/changelog',
    prompt: `Create a changelog plugin in this VitNode app. Staff publish release notes with a version tag, members react to them, and followers get a notification for each new release. ${READ_AND_CHECK}`,
  },
]

/* ------------------------------------------------------ What a plugin is */

export interface WhatPart {
  /** The label on the bright region of the screen. */
  chip: string
  Icon: LucideIcon
  screen: ScreenKey
  spot: Spot
  text: string
  title: string
}

export const WHAT_PARTS: readonly WhatPart[] = [
  {
    chip: 'The blog, in the menu',
    Icon: PanelsTopLeft,
    screen: 'blogIndex',
    spot: { b: 91, l: 28.2, r: 64, t: 1.4 },
    text: 'The blog brings its front page, its article pages and a page for each category, with a link for your menu.',
    title: 'Its own pages',
  },
  {
    chip: 'One section per plugin',
    Icon: LayoutDashboard,
    screen: 'adminArticles',
    spot: { b: 21, l: 0.8, r: 80.6, t: 49.5 },
    text: 'Blog and Forum each manage their content from their own section, beside the built-in screens.',
    title: 'Its own section in the admin panel',
  },
  {
    chip: 'One profile',
    Icon: UsersRound,
    screen: 'profile',
    spot: { b: 46, l: 1, r: 1, t: 33.5 },
    text: 'Nobody signs up twice. Members sign in once and use every plugin with the same profile.',
    title: 'The members you already have',
  },
]
