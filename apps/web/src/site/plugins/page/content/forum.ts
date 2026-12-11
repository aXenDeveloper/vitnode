// Every claim here was checked against plugins/forum/src/content/*, the
// forum guide (apps/web/content/docs/guides/forum.mdx), the similar topics
// route (plugins/forum/src/pages/topic-similar.tsx), the stored machine
// translations (packages/api/src/database/content-translations.ts) or a
// capture on this page.
import {
  ArrowUpDown,
  Bell,
  DoorOpen,
  Flag,
  FolderTree,
  Gauge,
  Globe,
  GripVertical,
  Heart,
  History,
  Hourglass,
  KeyRound,
  Languages,
  LayoutDashboard,
  Link2,
  ListTree,
  MessageSquareText,
  MessagesSquare,
  PenLine,
  Pin,
  Search,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'

import { screenSource } from '@/site/marketing/fragment'
import { REPOSITORY_URL } from '@/site/marketing/links'
import { SCREENS } from '@/site/marketing/screens'

import type { Piece, PluginPageContent } from '../types'

const PACKAGE = '@vitnode/forum@canary'

/** Whole components of the forum, cut out of 1600x866 captures along their own edges. */
const CUTS = {
  adminHead: {
    alt: 'The heading of the Forums screen in the admin panel: drag to reorder or nest forums and set who publishes straight away, with View Forums and Create Forum buttons.',
    radius: 20,
    rect: { h: 134, w: 1242, x: 334, y: 108 },
    src: screenSource('adminForums'),
  },
  adminNav: {
    alt: 'The core group of the admin panel menu: Dashboard, System, Users, Staff, Moderation and Artificial Intelligence.',
    radius: 20,
    rect: { h: 316, w: 300, x: 10, y: 96 },
    src: screenSource('adminForums'),
  },
  adminTree: {
    alt: 'The forum tree in the admin panel, up to 4 levels deep: Community, Brewing and Gear with their subforums, each row with a drag handle and its address.',
    radius: 20,
    rect: { h: 580, w: 1210, x: 350, y: 258 },
    src: screenSource('adminForums'),
  },
  feedCard: {
    alt: 'A topic card in the feed: Roast log #3 in Home roasting by Dev Patel, 10 points, with the first lines of the post.',
    radius: 22,
    rect: { h: 236, w: 1130, x: 20, y: 345 },
    src: screenSource('forumFeed'),
  },
  feedSort: {
    alt: 'The feed sorting tabs Hot, New, Active and Top, with Top set to this week.',
    radius: 20,
    rect: { h: 130, w: 544, x: 0, y: 206 },
    src: screenSource('forumFeed'),
  },
  forumHeader: {
    alt: 'The header of the Espresso forum: a cover photo, an icon, the description, 5 topics and 31 comments, and Follow and New topic buttons.',
    radius: 24,
    rect: { h: 462, w: 1240, x: 180, y: 206 },
    src: screenSource('forumPage'),
  },
  forumTree: {
    alt: 'The tree of forums beside the feed: Community, Brewing, Gear and Beans & roasting with their subforums and a count on each row.',
    radius: 22,
    rect: { h: 724, w: 400, x: 1180, y: 140 },
    src: screenSource('forumFeed'),
  },
  forumTreeShort: {
    alt: 'The tree of forums beside the feed: Community and Brewing with their subforums and a count on each row.',
    radius: 22,
    rect: { h: 446, w: 400, x: 1180, y: 140 },
    src: screenSource('forumFeed'),
  },
  roles: {
    alt: 'The roles table of the admin panel: Moderator, Administrator, Member and Guest, with the number of users in each.',
    radius: 12,
    rect: { h: 282, w: 608, x: 302, y: 178 },
    src: screenSource('roles'),
  },
  topicHeader: {
    alt: 'The header of a topic in Cold brew: Iced filter coffee vs cold brew, 8 points, by Jonas Berg, 6 replies, with Share and Follow buttons.',
    radius: 38,
    rect: { h: 333, w: 1242, x: 179, y: 203 },
    src: screenSource('forumTopic'),
    tab: { h: 12, w: 84, x: 223, y: 192 },
  },
} satisfies Record<string, FragmentCut>

const piece = (
  id: keyof typeof CUTS,
  place: Omit<Piece, 'cut' | 'id'>,
): Piece => ({ cut: CUTS[id], id, ...place })

export const FORUM_PAGE: PluginPageContent = {
  add: {
    caption:
      'Press Tabby to add a reaction. On the forum, each one is worth the points you decide.',
    configSnippet: `// vitnode.config.ts
plugins: [forumPlugin()]
// vitnode.api.config.ts
plugins: [forumApiPlugin()]`,
    faq: [
      {
        answer:
          'Yes. This site runs the same plugin right now. Open the live forum to sort the feed, search topics and read a thread before installing anything.',
        key: 'try',
        question: 'Can I try it first?',
      },
      {
        answer:
          'The plugin is open source under the MIT licence, so you can fork it or have your AI agent extend it. Member accounts live in VitNode itself, and removing the forum leaves every account and role untouched.',
        key: 'change',
        question: 'Can I change it, or take it out later?',
      },
    ],
    mark: 'under two minutes',
    package: PACKAGE,
    pet: { kind: 'reactor' },
    text: 'Install the package, add two lines to your config and run a migration — or hand the whole job to your AI agent with one prompt.',
    title: 'Add it in {mark}.',
  },
  comparison: {
    alternativeLabel: 'Discord, Discourse or Circle',
    eyebrow: 'Why switch',
    lead: 'Chat tools bury answers in a scroll. Hosted forums split your login and charge per tier. @vitnode/forum runs inside your own app and database.',
    mark: 'without the trade-offs',
    rows: [
      {
        alternative: 'Hidden behind chat scroll or a separate subdomain',
        criterion: 'Search & SEO',
        vitnode:
          'Every topic is an indexed page on your domain with canonical URLs, redirects and sitemap entries',
      },
      {
        alternative: 'Second account, separate profile and SSO paid add-ons',
        criterion: 'Member accounts',
        vitnode:
          'Shared login, roles, notifications and profiles with your blog, shop and custom plugins',
      },
      {
        alternative: 'Separate channels per language or manual copy-paste',
        criterion: 'Global members',
        vitnode:
          'AI translates topics and replies once per language, cached for every reader inside one monthly budget',
      },
      {
        alternative:
          'Opaque export formats, monthly SaaS tiers or Ruby plugins',
        criterion: 'Data & customisation',
        vitnode:
          'Standard PostgreSQL tables + TypeScript source your team or AI coding agent can extend',
      },
      {
        alternative: '$100–$400+/mo as traffic and seats grow',
        criterion: 'Licence cost',
        vitnode: '$0 forever under MIT · host on your own server or cloud',
      },
    ],
    title: 'Everything you like about forums, {mark}.',
    vitnodeLabel: '@vitnode/forum',
  },
  guide: 'guides/forum',
  hero: {
    lead: 'Good answers sink in a chat scroll within the hour. The forum plugin gives every topic its own page on your domain for search engines to find, shows similar topics while a member types a title, and translates threads so every language reads the same forum.',
    lines: ['Where community answers become', '{mark}'],
    live: 'Open the live forum',
    mark: 'pages people find.',
  },
  included: {
    items: [
      {
        Icon: Globe,
        key: 'seo',
        text: 'Each topic is a public page with a title, a description, a canonical address and a sitemap entry.',
        title: 'Ready for search engines',
      },
      {
        Icon: Link2,
        key: 'redirects',
        text: 'Rename a topic and the old address sends readers to the new one.',
        title: 'Old addresses keep working',
      },
      {
        Icon: KeyRound,
        key: 'account',
        text: 'Members post and react with the account they already use on your site.',
        title: 'One account',
      },
      {
        Icon: Search,
        key: 'search',
        text: 'Topics and replies are in the site search, so last year’s answer turns up before the question is asked again.',
        title: 'Search',
      },
      {
        Icon: Bell,
        key: 'notifications',
        text: 'Followers hear about new topics and replies, on the site and by email.',
        title: 'Notifications',
      },
      {
        Icon: History,
        key: 'history',
        text: 'An edited post keeps its earlier versions, the last 20 of them.',
        title: 'Edit history',
      },
    ],
    mark: 'come with it',
    text: 'The forum stands on the same base as every VitNode plugin, so all of this was working before anyone posted the first topic.',
    title: 'Search engines, accounts and notifications {mark}.',
  },
  other: {
    line: 'Publishing longer pieces too? The blog plugin uses the same members and the same login.',
    link: 'See the blog plugin',
    slug: 'blog',
  },
  pair: {
    cards: [
      {
        collage: {
          // From 64rem up about as tall as the language card beside it.
          height: { lg: 48, sm: 77.095 },
          pieces: [
            piece('feedCard', {
              lg: { w: 96, x: 4, y: 0 },
              sm: { w: 100, x: 0, y: 55.866 },
              z: 1,
            }),
            piece('roles', {
              lg: { w: 62, x: 0, y: 19 },
              sm: { w: 81.006, x: 0, y: 0 },
              z: 2,
            }),
            piece('adminNav', {
              lg: { w: 33, x: 64, y: 13 },
              sm: { w: 44.693, x: 55.307, y: 5.587 },
              z: 3,
            }),
          ],
        },
        eyebrow: 'Moderation',
        features: [
          {
            Icon: ShieldCheck,
            key: 'scope',
            text: 'A role can moderate one forum, or a forum and everything under it.',
            title: 'Scoped moderators',
          },
          {
            Icon: Flag,
            key: 'reports',
            text: 'Members report a topic or a reply. New posts can wait for a moderator’s yes.',
            title: 'Reports and approval',
          },
          {
            Icon: Pin,
            key: 'pin',
            text: 'A pinned topic opens its forum’s feed. A closed one takes no new replies.',
            title: 'Pin, close, move',
          },
        ],
        id: 'moderation',
        lead: 'A moderator can look after one forum or a whole branch of it. Reports land with them, and where approval is on, a new post waits for their yes.',
        mark: 'and keep the rest',
        title: 'Hand a moderator one forum {mark}.',
        tone: 'light',
      },
      {
        demo: {
          byline: 'Jonas Berg',
          kind: 'reply',
          note: 'Translated once per language, then shared with every reader.',
          switchLabel: 'Read the reply in',
          variants: [
            {
              code: 'en',
              label: 'English',
              text: 'Cold brew wins for me. Coarse grind, twelve hours in the fridge, and it tastes like chocolate instead of regret.',
            },
            {
              code: 'pl',
              label: 'Polski',
              text: 'U mnie wygrywa cold brew. Grube mielenie, dwanaście godzin w lodówce i smakuje jak czekolada, a nie jak żal.',
            },
            {
              code: 'ja',
              label: '日本語',
              text: '私はコールドブリュー派です。粗挽きで冷蔵庫に12時間。後悔ではなく、チョコレートの味がします。',
            },
          ],
        },
        eyebrow: 'Languages and AI',
        features: [
          {
            Icon: Languages,
            key: 'translate',
            text: 'Titles, posts and replies, with the original one click away.',
            title: 'Automatic translation',
          },
          {
            Icon: PenLine,
            key: 'ask',
            text: 'Proofread, rewrite, shorten or change the tone of the selected text.',
            title: 'Quick Ask in the editor',
          },
          {
            Icon: Gauge,
            key: 'budget',
            text: 'Both run on the model you connect, and the cost comes out of the monthly AI budget you set.',
            title: 'One AI budget',
          },
        ],
        id: 'languages',
        lead: 'With AI set up, topics and replies are translated automatically, so each reader gets the thread in their own language with a link back to the original. Try it on the reply below.',
        mark: 'read in Polish',
        title: 'Written in English, {mark}.',
        tone: 'dark',
      },
    ],
    eyebrow: 'Looked after',
    mark: 'in every language',
    text: 'Moderators get their own tools, and readers get topics in their own language.',
    title: 'Kept civil, {mark}.',
  },
  source: `${REPOSITORY_URL}/tree/canary/plugins/forum`,
  splits: [
    {
      collage: {
        height: { lg: 62.857, sm: 120.67 },
        pieces: [
          piece('topicHeader', {
            lg: { w: 95.714, x: 4.286, y: 2 },
            sm: { w: 100, x: 0, y: 2.793 },
            z: 1,
          }),
          piece('feedSort', {
            lg: { w: 45.714, x: 38.571, y: 33.714 },
            sm: { w: 72.626, x: 27.374, y: 32.402 },
            z: 2,
          }),
          piece('forumTreeShort', {
            lg: { w: 32.286, x: 0, y: 26.571 },
            sm: { w: 61.453, x: 0, y: 51.397 },
            z: 3,
          }),
        ],
      },
      eyebrow: 'What members see',
      features: [
        {
          Icon: ArrowUpDown,
          key: 'sort',
          text: 'Hot, New, Active, Top or Most viewed. Top covers today, this week or all time.',
          title: 'A feed they sort',
        },
        {
          Icon: Heart,
          key: 'points',
          text: 'Each reaction is worth what you set. A topic’s points are its reactions added up.',
          title: 'Points from reactions',
        },
        {
          Icon: SearchCheck,
          key: 'similar',
          text: 'While a member types a title, matching topics drop down right under the field so answered questions get solved before a duplicate is posted.',
          title: 'Similar topics first',
        },
      ],
      id: 'members',
      mark: 'You stay out of it.',
      paragraphs: [
        'The forum home is one feed of topics from every forum a member can read. Following a forum or a single topic brings the news to them, and a dot marks whatever they have not opened yet.',
        'Inside a topic, replies nest up to six levels deep. By level six the thread is usually about something else, which is how you know the community is alive.',
      ],
      title: 'Members sort the feed. {mark}',
    },
    {
      collage: {
        height: { lg: 66.571, sm: 89.385 },
        pieces: [
          piece('adminHead', {
            lg: { w: 91.429, x: 0, y: 0 },
            sm: { w: 100, x: 0, y: 0 },
            z: 1,
          }),
          piece('adminTree', {
            lg: { w: 94.286, x: 0, y: 9.429 },
            sm: { w: 100, x: 0, y: 12.849 },
            z: 2,
          }),
          piece('forumHeader', {
            lg: { w: 74.286, x: 25.714, y: 38.857 },
            sm: { w: 91.62, x: 8.38, y: 54.749 },
            z: 3,
          }),
        ],
      },
      eyebrow: 'What you manage',
      features: [
        {
          Icon: GripVertical,
          key: 'tree',
          text: 'Up to four levels of forums and subforums, reordered by hand.',
          title: 'A tree you drag',
        },
        {
          Icon: Hourglass,
          key: 'publish',
          text: 'Chosen per forum. Announcements can wait for approval while the rest goes live.',
          title: 'Publish now or after a check',
        },
        {
          Icon: DoorOpen,
          key: 'door',
          text: 'A cover, an icon, a description and a Follow button of its own.',
          title: 'A front door for each forum',
        },
      ],
      id: 'owner',
      mark: 'The developer can stay at lunch.',
      paragraphs: [
        'Forums nest up to four levels deep, and you reorder them by hand in the admin panel. Each one gets an icon, a colour and a description you can write in every language of your site.',
        'The rules live on the forum too: who sees it, who reads, who replies, and whether a new topic goes live at once or waits for a moderator. A subforum follows its parent until you say otherwise.',
      ],
      title: 'Drag your forums into shape. {mark}',
    },
  ],
  stage: {
    height: { lg: 47.4, sm: 74.86 },
    highlights: [
      {
        Icon: ArrowUpDown,
        caption:
          'One feed of topics from every forum, sorted by Hot, New, Active, Top or Most viewed.',
        key: 'feed',
        label: 'Topic feed',
        pieces: ['feedSort', 'feedCard'],
      },
      {
        Icon: ListTree,
        caption:
          'Forums nest up to four levels deep, with a count on every row.',
        key: 'tree',
        label: 'Forum tree',
        pieces: ['forumTree'],
      },
      {
        Icon: Heart,
        caption:
          'Reactions add up to points, so a useful topic climbs. Replies nest six levels deep.',
        key: 'points',
        label: 'Points and replies',
        pieces: ['topicHeader'],
      },
      {
        Icon: DoorOpen,
        caption:
          'Each forum gets a cover, an icon, a description and a Follow button of its own.',
        key: 'door',
        label: 'Forum pages',
        pieces: ['forumHeader'],
      },
    ],
    overview:
      'Real pieces of the forum running on this site. Pick one to bring it forward.',
    pieces: [
      piece('topicHeader', {
        depth: 5,
        lg: { w: 42, x: 33, y: 0 },
        z: 1,
      }),
      piece('feedCard', {
        depth: 8,
        lg: { w: 64, x: 0, y: 12.4 },
        sm: { w: 100, x: 0, y: 18.436 },
        z: 2,
      }),
      piece('forumTree', {
        depth: 12,
        lg: { w: 23.6, x: 76.4, y: 0 },
        z: 3,
      }),
      piece('feedSort', {
        depth: 14,
        lg: { w: 31, x: 0, y: 0 },
        sm: { w: 65.922, x: 0, y: 0 },
        z: 4,
      }),
      piece('forumHeader', {
        depth: 20,
        lg: { w: 56, x: 15, y: 26.4 },
        sm: { w: 83.799, x: 16.201, y: 43.017 },
        z: 5,
      }),
    ],
  },
  strip: {
    eyebrow: 'Every screen of the forum',
    shots: [
      {
        Icon: MessagesSquare,
        key: 'feed',
        label: 'Feed',
        line: 'Topics from every forum a member can read, sorted by Hot, New, Active or Top. Nobody has to visit twelve forums to find out what happened.',
        screen: SCREENS.forumFeed,
        title: 'One feed for every forum.',
      },
      {
        Icon: MessageSquareText,
        key: 'topic',
        label: 'Topic',
        line: 'Replies nest six levels deep and reactions add up to points, so the useful answer climbs. The off-topic one stays where it is.',
        screen: SCREENS.forumTopic,
        title: 'Replies that nest, points that add up.',
      },
      {
        Icon: FolderTree,
        key: 'forum',
        label: 'Forum',
        line: 'A cover, an icon, a description and a Follow button, so members can subscribe to the espresso talk and skip the rest.',
        screen: SCREENS.forumPage,
        title: 'Every forum gets a front door.',
      },
      {
        Icon: LayoutDashboard,
        key: 'admin',
        label: 'Admin panel',
        line: 'Drag forums into place, nest them four levels deep and choose who posts straight away. No developer was called.',
        screen: SCREENS.adminForums,
        title: 'The whole tree, in your admin panel.',
      },
    ],
  },
}
