// The words and data of the /plugins hub. The page is English-only (see
// `@/site/english-only`), so the copy lives here instead of in locale files.
import type { LucideIcon } from 'lucide-react'

import {
  BookOpen,
  Bot,
  Braces,
  Copy,
  Database,
  Languages,
  LayoutDashboard,
  MessagesSquare,
  PanelsTopLeft,
  PenLine,
  Route,
  ToggleRight,
  Wallet,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { ScreenKey } from '@/site/marketing/screens'

import { aiWindowSource, screenSource } from '@/site/marketing/fragment'
import { headingMark } from '@/site/marketing/shared'

import type { Spot } from './hub-window'

/* ------------------------------------------------------------- Commands */

export const MANAGERS = ['npm', 'pnpm', 'bun'] as const

export type Manager = (typeof MANAGERS)[number]

/** The blog is the example: it is the plugin with a package to install. */
export const ADD_COMMAND: Record<Manager, string> = {
  bun: 'bun add @vitnode/blog@canary',
  npm: 'npm install @vitnode/blog@canary',
  pnpm: 'pnpm add @vitnode/blog@canary',
}

/** The generator, with `site-notes`, the name the docs use. */
export const MAKE_COMMAND: Record<Manager, string> = {
  bun: 'bun create vitnode-app@canary site-notes --plugin',
  npm: 'npm create vitnode-app@canary site-notes -- --plugin',
  pnpm: 'pnpm create vitnode-app@canary site-notes --plugin',
}

/* ------------------------------------------------------------ Fragments */

/** The admin sidebar with the Blog and Forum sections, cut from the article list. */
export const ADMIN_NAV_CUT: FragmentCut = {
  alt: 'The admin sidebar with a Blog section holding Articles and Categories and a Forum section holding Forums.',
  radius: 18,
  rect: { h: 248, w: 296, x: 12, y: 436 },
  src: screenSource('adminArticles'),
}

/** The review sheet of the blog, from the dark capture the home page uses. */
export const AI_REVIEW_CUT: FragmentCut = {
  alt: 'The AI review sheet of the article editor: one thing worth fixing and two nice to have, each with a Dismiss button.',
  radius: 16,
  rect: { h: 800, w: 480, x: 1105, y: 15 },
  src: aiWindowSource('review'),
}

/** The list of AI switches in the admin panel, from the same dark captures. */
export const AI_ACTIONS_CUT: FragmentCut = {
  alt: 'The AI actions list in the admin panel: the blog plugin registered two, Review article before publishing and Translate article field, each with a switch.',
  radius: 21,
  rect: { h: 298, w: 1210, x: 350, y: 248 },
  src: aiWindowSource('actions'),
}

/* ----------------------------------------------------------------- Hero */

export const HERO = {
  lead: 'A plugin adds one whole feature to your VitNode app. It brings its own pages and its own admin screens, and your members reach it with the account they already have. There is no Allen key in the box.',
  title: ['Features that arrive', 'already assembled.'],
} as const

/* ---------------------------------------------------------------- Shelf */

export const SHELF = {
  eyebrow: 'On the shelf',
  lead: 'Blog and Forum are built by the VitNode team, and both run on this site. More are on the way, and the next one could be yours. The credit is still available.',
  title: <>Two plugins so far. {headingMark('Plenty of shelf left.')}</>,
}

export interface ShelfView {
  label: string
  screen: ScreenKey
}

export interface ShelfPlugin {
  /** What the plugin does with AI, in a few words. */
  ai: string
  Icon: LucideIcon
  link: string
  name: string
  slug: 'blog' | 'forum'
  text: string
  /** Whole screens of the plugin: two public ones and the admin panel. */
  views: readonly ShelfView[]
}

export const SHELF_PLUGINS: readonly ShelfPlugin[] = [
  {
    ai: 'Reviews an article before it goes out and translates it',
    Icon: PenLine,
    link: 'See the blog plugin',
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

/* -------------------------------------------------------------------- AI */

export const AI = {
  eyebrow: 'AI, included',
  lead: 'A plugin can bring AI features of its own. The blog brings two: a review before an article goes out, and a translation for any field. Each one is a switch in your admin panel.',
  more: 'They all spend from the one monthly budget you set, so a new plugin never shows up with its own invoice.',
  title: <>Plugins bring the AI. {headingMark('You hold the budget.')}</>,
}

export interface AiPoint {
  Icon: LucideIcon
  link?: { href: string; label: string }
  text: string
  title: string
}

export const AI_POINTS: readonly AiPoint[] = [
  {
    Icon: ToggleRight,
    text: 'Every AI feature has its own switch, model and limits. Off is also a setting.',
    title: 'A switch per feature',
  },
  {
    Icon: Wallet,
    text: 'The core and every plugin spend from the same monthly limit, and one overview shows where it went.',
    title: 'One budget for all of it',
  },
  {
    Icon: Bot,
    link: { href: '/llms-full.txt', label: 'Docs for AI agents' },
    text: 'Building your own? The docs ship as one text file, so your AI agent can read the whole manual. Somebody had to.',
    title: 'Docs your agent can read',
  },
]

/* ------------------------------------------------------ What a plugin is */

export const WHAT = {
  eyebrow: 'What a plugin is',
  lead: 'You add it once. These three things come with it.',
  title: <>One plugin is {headingMark('one whole feature')}.</>,
}

export interface WhatPart {
  /** The label on the bright region of the screen. */
  chip: string
  screen: ScreenKey
  spot: Spot
  text: string
  title: string
}

export const WHAT_PARTS: readonly WhatPart[] = [
  {
    chip: 'The blog, in the menu',
    screen: 'blogIndex',
    spot: { b: 91, l: 28.2, r: 64, t: 1.4 },
    text: 'The blog brings its front page, its article pages and a page for each category, with a link for your menu.',
    title: 'Its own pages',
  },
  {
    chip: 'One section per plugin',
    screen: 'adminArticles',
    spot: { b: 21, l: 0.8, r: 80.6, t: 49.5 },
    text: 'Blog and Forum each manage their content from their own section, beside the built-in screens.',
    title: 'Its own section in the admin panel',
  },
  {
    chip: 'One profile',
    screen: 'profile',
    spot: { b: 46, l: 1, r: 1, t: 33.5 },
    text: 'Nobody signs up twice. Members sign in once and use every plugin with the same profile.',
    title: 'The members you already have',
  },
]

/* -------------------------------------------------------------- Anatomy */

export const ANATOMY = {
  eyebrow: 'Anatomy of a plugin',
  lead: 'A plugin is one package. This is the src folder of the blog, as it sits in the VitNode repository. Two config files describe its two halves, and every other folder is one part of the feature.',
  more: 'Your app lists the plugin in two config files, one line in each. VitNode reads them when it builds and connects the pages, the API routes, the admin navigation and the translations by itself.',
  title: <>Open one up. {headingMark('It is folders all the way down.')}</>,
}

export interface AnatomyPart {
  Icon: LucideIcon
  /** The file inside `plugins/blog/src`. */
  path: string
  text: string
  title: string
}

export const ANATOMY_PARTS: readonly AnatomyPart[] = [
  {
    Icon: PanelsTopLeft,
    path: 'config.tsx',
    text: 'The half that runs in the browser: the pages, the menu item and the translations.',
    title: 'The web half',
  },
  {
    Icon: Braces,
    path: 'config.api.ts',
    text: 'The half that runs on the server: typed API modules, permissions, events and AI actions. A wrong path fails the build instead of the page.',
    title: 'The API half',
  },
  {
    Icon: Route,
    path: 'routes.ts',
    text: 'Every address the plugin owns, with its own loading skeleton and cache rules. A page loads its code when somebody opens it.',
    title: 'Pages',
  },
  {
    Icon: Database,
    path: 'content/post.ts',
    text: 'Describe the fields once. VitNode makes the database tables and the admin form from the description.',
    title: 'Content types',
  },
  {
    Icon: LayoutDashboard,
    path: 'admin/nav.tsx',
    text: 'Sidebar entries and forms that sit beside the built-in ones. VitNode finds them in the package by itself.',
    title: 'Admin screens',
  },
  {
    Icon: Languages,
    path: 'locales/en.json',
    text: 'One file per language. Your app can replace any line, which settles most arguments about wording.',
    title: 'Translations',
  },
]

/** The file the poster opens: an excerpt of the real `plugins/blog/src/admin/nav.tsx`. */
export const ANATOMY_FILE = {
  code: `export const adminNav = {
  pluginId: manifest.id,
  contentTypes: [blogPostNav, blogCategoryNav],
} satisfies AdminNavPluginSource;`,
  path: 'admin/nav.tsx',
}

export interface TreeEntry {
  depth: 0 | 1
  /** The file the poster has open. */
  isActive?: boolean
  isFolder?: boolean
  name: string
}

/** `plugins/blog/src`, abridged: its folders and the files the parts point at. */
export const ANATOMY_TREE: readonly TreeEntry[] = [
  { depth: 0, isFolder: true, name: 'admin' },
  { depth: 1, isActive: true, name: 'nav.tsx' },
  { depth: 0, isFolder: true, name: 'api' },
  { depth: 1, name: 'event-definitions.ts' },
  { depth: 0, isFolder: true, name: 'content' },
  { depth: 1, name: 'post.ts' },
  { depth: 0, isFolder: true, name: 'database' },
  { depth: 0, isFolder: true, name: 'emails' },
  { depth: 0, isFolder: true, name: 'locales' },
  { depth: 1, name: 'en.json' },
  { depth: 0, isFolder: true, name: 'pages' },
  { depth: 0, name: 'config.api.ts' },
  { depth: 0, name: 'config.tsx' },
  { depth: 0, name: 'routes.ts' },
  { depth: 0, name: 'staff-permissions.ts' },
]

/* ---------------------------------------------------- After the command */

export const AFTER = {
  eyebrow: 'After the command',
  title: <>Add one, and it shows up {headingMark('in your admin panel')}.</>,
}

export const AFTER_STEPS = [
  {
    Icon: Copy,
    text: 'It adds the plugin to your app.',
    title: 'Copy the command',
  },
  {
    Icon: BookOpen,
    text: 'It switches the plugin on in a few short steps.',
    title: 'Follow the guide',
  },
  {
    Icon: LayoutDashboard,
    text: 'The plugin has its own section there, beside the built-in ones.',
    title: 'Open your admin panel',
  },
] as const

/* -------------------------------------------------------- Build your own */

export const BUILD = {
  caption: 'Every plugin arrives as one package. The cat is not included.',
  eyebrow: 'Build your own',
  lead: 'One command makes a working plugin with its first page and adds it to your app. The lessons then grow it into a real feature: an API, a database table, permissions and an admin screen.',
  title: (
    <>Need a feature nobody has built? {headingMark('Build it as a plugin.')}</>
  ),
}
