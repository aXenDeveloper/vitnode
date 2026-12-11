// The words and data of the /plugins hub. The page is English-only (see
// `@/site/english-only`), so the copy lives here instead of in locale files.
// Every claim was checked against the code: the CLI in packages/api/scripts/cli,
// create-vitnode-app, plugins/blog/src and apps/web/content/docs.
import type { LucideIcon } from 'lucide-react'

import {
  Boxes,
  Braces,
  BriefcaseBusiness,
  CalendarDays,
  Copy,
  Database,
  FileText,
  Languages,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  PanelsTopLeft,
  PenLine,
  Route,
  ShieldCheck,
  ToggleRight,
  UsersRound,
  Vote,
  Wallet,
  Wrench,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { ScreenKey } from '@/site/marketing/screens'
import type { PackageManager } from '@/site/marketing/use-package-manager'

import { aiWindowSource, screenSource } from '@/site/marketing/fragment'
import { headingMark } from '@/site/marketing/shared'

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

/* ------------------------------------------------------------ Fragments */

/** The admin sidebar with the Blog and Forum sections, cut from the article list. */
export const ADMIN_NAV_CUT: FragmentCut = {
  alt: 'The admin sidebar with a Blog section holding Articles and Categories and a Forum section holding Forums.',
  radius: 18,
  rect: { h: 248, w: 296, x: 12, y: 436 },
  src: screenSource('adminArticles'),
}

/** The list of AI switches in the admin panel, from the same dark captures. */
export const AI_ACTIONS_CUT: FragmentCut = {
  alt: 'The AI actions list in the admin panel: the blog plugin registered two, Review article before publishing and Translate article field, each with a switch.',
  radius: 21,
  rect: { h: 298, w: 1210, x: 350, y: 248 },
  src: aiWindowSource('actions'),
}

/** The article list in the admin panel, which the content type's `admin` block lays out. */
const ARTICLE_TABLE_CUT: FragmentCut = {
  alt: 'Six rows of the article list in the admin panel: each with a cover, a title, its authors and a Draft or Published status.',
  radius: 16,
  rect: { h: 552, w: 702, x: 350, y: 304 },
  src: screenSource('adminArticles'),
}

/** The top of an article page, at the address `routes.ts` gives it. */
const ARTICLE_HEADER_CUT: FragmentCut = {
  alt: 'The top of an article page: Guides and Community labels, the title Cold brew season is coming, the author, the date and a one minute reading time.',
  radius: 20,
  rect: { h: 355, w: 840, x: 380, y: 195 },
  src: screenSource('blogPost'),
}

/* ----------------------------------------------------------------- Hero */

export const HERO = {
  eyebrow: 'Plugins',
  lead: 'Skip the forum on a subdomain with its own login. Official plugins add a blog or a forum to your VitNode app, and your AI coding agent can build the next one on the accounts, roles, search and admin panel you already have. There is no Allen key in the box.',
  title: ['Install a forum or a blog.', 'Ask your AI agent for the rest.'],
} as const

/* ---------------------------------------------------------------- Shelf */

export const SHELF = {
  eyebrow: 'Official plugins',
  lead: 'Blog and Forum are built by the VitNode team and run on this site right now. Install either one, or point your AI agent at their source before it writes a plugin of its own. Both are MIT licensed.',
  title: <>Start with ours. {headingMark('Read the source for yours.')}</>,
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

/* ---------------------------------------------------- Build with AI agents */

export const STUDIO = {
  caption:
    'Every plugin arrives as one package. Your agent reads all 400+ docs pages, so you do not have to.',
  cliNote:
    'Run it from the root of a Turborepo workspace. It makes a working plugin with its first page and adds it to your app, ready for your agent to grow.',
  eyebrow: 'Build with AI agents',
  helper:
    'Works with Claude Code, Cursor, Codex and any agent that reads files. Every new VitNode app ships with an AGENTS.md for it.',
  lead: 'Open your VitNode project in Claude Code, Cursor or Codex and ask in plain English. Accounts, roles, moderation, search and the admin panel already exist in core, so your agent only writes the part that is new.',
  sketch: 'A sketch of a possible result, drawn with VitNode’s own components.',
  title: (
    <>Describe the feature. {headingMark('Your AI agent builds the plugin.')}</>
  ),
}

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

export interface Pillar {
  Icon: LucideIcon
  text: string
  title: string
}

export const PILLARS: readonly Pillar[] = [
  {
    Icon: Boxes,
    text: 'Sign-in, roles, moderation, notifications and site search come from core. Your agent builds on them instead of writing them again.',
    title: 'Most of it already exists',
  },
  {
    Icon: FileText,
    text: 'Agents read /llms-full.txt, any docs page as .md, and the whole source of the Blog and Forum plugins.',
    title: 'Docs in plain text',
  },
  {
    Icon: ShieldCheck,
    text: 'TypeScript checks every API call, and vitnode doctor checks permission guards, duplicate routes and how the plugin is registered.',
    title: 'Checked before it ships',
  },
]

/* -------------------------------------------------------------- Anatomy */

export const ANATOMY = {
  eyebrow: 'Anatomy of a plugin',
  lead: 'This is the src folder of the blog plugin, as it sits in the VitNode repository. Pick a file to see a real excerpt and what VitNode makes from it.',
  more: 'Your app adds the plugin with one line in each of its two config files. From there, it is folders all the way down.',
  title: (
    <>
      One file describes the article. {headingMark('VitNode builds the rest.')}
    </>
  ),
}

/** What a file turns into: a whole component cut from a capture, or a whole screen in a window. */
export type AnatomyResult =
  | { cut: FragmentCut; kind: 'cut' }
  | { kind: 'screen'; screen: ScreenKey }

export interface AnatomyPart {
  /** A real excerpt of the file; `// …` marks the lines left out. */
  code: string
  Icon: LucideIcon
  /** What VitNode makes from the file, in one line. */
  makes: string
  /** The file inside `plugins/blog/src`. */
  path: string
  result: AnatomyResult
  text: string
  title: string
}

export const ANATOMY_PARTS: readonly AnatomyPart[] = [
  {
    code: `export const blogPostContentType = defineContentType({
  id: "blog.post",
  tableName: "blog_posts",
  publication: true,
  autoTranslate: { fields: ["content"] },
  reactions: true,
  follow: true,
  liveEditing: true,
  // … fields, search, delivery and admin
});`,
    Icon: Database,
    makes:
      'The blog_posts table, the public API, the admin editor, site search, sitemap and hreflang entries.',
    path: 'content/post.ts',
    result: { cut: ARTICLE_TABLE_CUT, kind: 'cut' },
    text: 'Describe the fields and switches once. VitNode makes the table, the API and the editor from it.',
    title: 'Content types',
  },
  {
    code: `export const blogApiPlugin = () =>
  buildApiPlugin({
    manifest,
    aiActions: blogAiActions,
    eventDefinitions: blogEventDefinitions,
    // … modules and messages
    permissionStaff: staffPermissions,
  });`,
    Icon: Braces,
    makes:
      'Typed routes your pages call with fetcher, and the blog’s two AI actions in your admin panel.',
    path: 'config.api.ts',
    result: { cut: AI_ACTIONS_CUT, kind: 'cut' },
    text: 'The half that runs on the server: API modules, staff permissions, events and AI actions.',
    title: 'The API half',
  },
  {
    code: `export const blogPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/blog/locales/en.json",
    },
    messages,
    navigation: { items: [articlesNavItem] },
    routes,
  });`,
    Icon: PanelsTopLeft,
    makes: 'The Blog link in your menu, and the pages it opens.',
    path: 'config.tsx',
    result: { kind: 'screen', screen: 'blogIndex' },
    text: 'The half that runs in the browser: the pages, the menu link and the translations.',
    title: 'The web half',
  },
  {
    code: `export const routes = definePluginRoutes([
  page("/blog", {
    cache: { maxAge: 300, staleWhileRevalidate: 60 },
    component: lazy(() => import("./pages/blog-page")),
    pendingComponent: BlogPendingSkeleton,
  }),
  page("/blog/article/:slug", {
  // …`,
    Icon: Route,
    makes:
      'The /blog page, one page per category and one per article, each cached for five minutes.',
    path: 'routes.ts',
    result: { cut: ARTICLE_HEADER_CUT, kind: 'cut' },
    text: 'Every address the plugin owns, with its loading skeleton and cache rules. A page loads its code when somebody opens it.',
    title: 'Pages',
  },
  {
    code: `export const blogPostNav = {
  definition: blogPostContentType,
  icon: <NotebookPenIcon />,
};

export const adminNav = {
  pluginId: manifest.id,
  contentTypes: [blogPostNav, blogCategoryNav],
} satisfies AdminNavPluginSource;`,
    Icon: LayoutDashboard,
    makes:
      'The Blog section of the admin sidebar, with no extra line in your config.',
    path: 'admin/nav.tsx',
    result: { cut: ADMIN_NAV_CUT, kind: 'cut' },
    text: 'Sidebar entries that sit beside the built-in ones. VitNode finds them in the package by itself.',
    title: 'Admin screens',
  },
  {
    code: `{
  "@vitnode/blog": {
    "title": "Blog",
    "content": {
      "post": {
        "title": "Articles",
        "desc": "Write and manage your blog articles.",
        …`,
    Icon: Languages,
    makes:
      'Every label on the blog’s screens, from Articles to the line under it.',
    path: 'locales/en.json',
    result: { kind: 'screen', screen: 'adminArticles' },
    text: 'One file per language. Your app can replace any line, which settles most arguments about wording.',
    title: 'Translations',
  },
]

export interface TreeEntry {
  depth: 0 | 1
  /** The part this row opens, by its path. */
  file?: string
  isFolder?: boolean
  name: string
}

/** `plugins/blog/src`, abridged: its folders and the files the parts point at. */
export const ANATOMY_TREE: readonly TreeEntry[] = [
  { depth: 0, isFolder: true, name: 'admin' },
  { depth: 1, file: 'admin/nav.tsx', name: 'nav.tsx' },
  { depth: 0, isFolder: true, name: 'api' },
  { depth: 1, name: 'event-definitions.ts' },
  { depth: 0, isFolder: true, name: 'content' },
  { depth: 1, file: 'content/post.ts', name: 'post.ts' },
  { depth: 0, isFolder: true, name: 'database' },
  { depth: 0, isFolder: true, name: 'emails' },
  { depth: 0, isFolder: true, name: 'locales' },
  { depth: 1, file: 'locales/en.json', name: 'en.json' },
  { depth: 0, isFolder: true, name: 'pages' },
  { depth: 0, file: 'config.api.ts', name: 'config.api.ts' },
  { depth: 0, file: 'config.tsx', name: 'config.tsx' },
  { depth: 0, file: 'routes.ts', name: 'routes.ts' },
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
    text: 'It adds the package to your app.',
    title: 'Copy the command',
  },
  {
    Icon: Wrench,
    text: 'List the plugin in your two config files and run the migrations.',
    title: 'Follow the guide',
  },
  {
    Icon: LayoutDashboard,
    text: 'Each plugin gets its own section there, beside the built-in ones.',
    title: 'Open your admin panel',
  },
] as const

/* -------------------------------------------------------------------- AI */

export const AI = {
  eyebrow: 'AI, included',
  lead: 'A plugin can bring AI features of its own. The blog brings two: a review before an article goes out, and a translation for any field. Each one is a switch in your admin panel.',
  more: 'They all spend from the one monthly budget you set, so a new plugin never shows up with its own invoice.',
  title: <>Plugins bring the AI. {headingMark('You hold the budget.')}</>,
}

export interface AiScreen {
  alt: string
  key: 'actions' | 'review'
  label: string
}

/** Whole screens of the AI features the blog brings, from the dark captures the home page uses. */
export const AI_SCREENS: readonly AiScreen[] = [
  {
    alt: 'The article editor with the AI review sheet open: one thing worth fixing and two nice to have, each with a Dismiss button.',
    key: 'review',
    label: 'Review before publishing',
  },
  {
    alt: 'The AI actions list in the admin panel: the blog plugin registered two, Review article before publishing and Translate article field, each with a switch, above the actions of the core.',
    key: 'actions',
    label: 'Switches in the admin panel',
  },
]

export interface AiPoint {
  Icon: LucideIcon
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
    Icon: UsersRound,
    text: 'Each role gets its own monthly AI points and daily limits, so one keen member cannot spend the month by Tuesday.',
    title: 'Limits per role',
  },
]

/* ------------------------------------------------------ What a plugin is */

export const WHAT = {
  eyebrow: 'What a plugin is',
  lead: 'You add it once. These three things come with it. Pick one to see where it lives.',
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
