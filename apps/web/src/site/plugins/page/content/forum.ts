// Every claim here was checked against plugins/forum/src/content/*, the
// forum guide (apps/web/content/docs/guides/forum.mdx) or a capture on this page.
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
  ShieldCheck,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'

import { aiWindowSource, screenSource } from '@/site/marketing/fragment'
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
  aiMenu: {
    alt: 'The Quick Ask menu of the editor: Proofread, Rewrite, Concise, and the tones Friendly and Professional.',
    radius: 24,
    rect: { h: 509, w: 461, x: 683, y: 352 },
    src: aiWindowSource('write'),
  },
  commentSort: {
    alt: 'The switch above the replies: Oldest, Newest or Most points.',
    radius: 20,
    rect: { h: 80, w: 436, x: 1004, y: 646 },
    src: aiWindowSource('translate'),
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
  reactions: {
    alt: 'Two reactions under a post: a thumbs up given 6 times and a surprised face given twice.',
    radius: 20,
    rect: { h: 60, w: 148, x: 166, y: 503 },
    src: aiWindowSource('translate'),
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
  translated: {
    alt: 'The end of a post read in Polish, with the note Automatically translated from English and a Show original link.',
    radius: 20,
    rect: { h: 118, w: 934, x: 156, y: 360 },
    src: aiWindowSource('translate'),
  },
} satisfies Record<string, FragmentCut>

const piece = (
  id: keyof typeof CUTS,
  place: Omit<Piece, 'cut' | 'id'>,
): Piece => ({ cut: CUTS[id], id, ...place })

export const FORUM_PAGE: PluginPageContent = {
  add: {
    caption:
      'Tabby reacts to everything. On the forum, each reaction is worth the points you decide.',
    commands: {
      bun: `bun add ${PACKAGE}`,
      npm: `npm install ${PACKAGE}`,
      pnpm: `pnpm add ${PACKAGE}`,
    },
    mark: 'one command',
    move: 'Moving from another forum? There is no importer, so the posts you have today stay where they are.',
    // Delete on the day @vitnode/forum is published.
    note: 'Not on npm yet. Today it ships in the VitNode repository.',
    pet: { kind: 'reactor' },
    text: 'Run this in your VitNode app. The guide covers the rest: switching the plugin on, the migration and your first forums.',
    title: 'Add it with {mark}.',
  },
  guide: 'guides/forum',
  hero: {
    lead: 'The forum plugin gives your VitNode site a tree of forums, topics your members write and replies that nest six levels deep. Reactions add up to points, so a useful topic climbs the feed.',
    lines: ['Forums, topics and threaded replies.', '{mark}'],
    live: 'Open the live forum',
    mark: 'Bring your own opinions.',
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
          height: { lg: 60, sm: 77.095 },
          pieces: [
            piece('feedCard', {
              lg: { w: 96, x: 4, y: 0 },
              sm: { w: 100, x: 0, y: 55.866 },
              z: 1,
            }),
            piece('roles', {
              lg: { w: 70, x: 0, y: 25 },
              sm: { w: 81.006, x: 0, y: 0 },
              z: 2,
            }),
            piece('adminNav', {
              lg: { w: 36, x: 64, y: 15 },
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
        collage: {
          // Phones: the translated line on top, reactions and the reply order
          // side by side under it, the Quick Ask menu centred below, so no
          // piece hides another.
          height: { lg: 60, sm: 100 },
          pieces: [
            piece('topicHeader', { lg: { w: 100, x: 0, y: 0 }, z: 1 }),
            piece('translated', {
              lg: { w: 70, x: 0, y: 23.6 },
              sm: { w: 100, x: 0, y: 0 },
              z: 2,
            }),
            piece('reactions', {
              lg: { w: 17, x: 3, y: 36.2 },
              sm: { w: 30, x: 0, y: 17 },
              z: 3,
            }),
            piece('commentSort', {
              lg: { w: 52, x: 3, y: 47 },
              sm: { w: 66, x: 34, y: 17 },
              z: 4,
            }),
            piece('aiMenu', {
              lg: { w: 36, x: 64, y: 20 },
              sm: { w: 60, x: 20, y: 34 },
              z: 5,
            }),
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
            text: 'Both run on the model you connect, inside a monthly limit you set.',
            title: 'One AI budget',
          },
        ],
        id: 'languages',
        lead: 'Topics and replies are translated automatically, so each reader gets the thread in their own language with a link back to the original. A post is translated once and the result is shared with everyone.',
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
          Icon: ListTree,
          key: 'tree',
          text: 'Forums and subforums sit beside the feed, with a count on every row.',
          title: 'Every forum in reach',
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
