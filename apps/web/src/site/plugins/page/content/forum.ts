import {
  ArrowUpDown,
  Bell,
  Blocks,
  CodeXml,
  Coins,
  CreditCard,
  DoorOpen,
  Gauge,
  Globe,
  GripVertical,
  Heart,
  History,
  Hourglass,
  KeyRound,
  Languages,
  Link2,
  ListTree,
  PenLine,
  Pin,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'

import { screenSource } from '@/site/marketing/fragment'
import { REPOSITORY_URL } from '@/site/marketing/links'

import type { Piece, PluginPageContent } from '../types'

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
    rect: { h: 446, x: 1180, w: 400, y: 140 },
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
    caption: 'Give Tabby a reaction. He’s been answering questions all day.',
    firstStep: 'Open Forums in AdminCP and create your first board.',
    faq: [
      {
        key: 'accounts',
        question: 'Do members need a second account?',
        answer:
          'No. They can post with the VitNode account they already use in your app.',
      },
      {
        key: 'private',
        question: 'Can I keep a board private?',
        answer:
          'Yes. Choose which roles can read or post in each board. Check access as a guest before sharing the link.',
      },
      {
        key: 'ai',
        question: 'Do I need an AI provider?',
        answer:
          'No. Members can start topics and reply without AI. Connect a provider if you want AI features such as translation.',
      },
    ],
    mark: 'your VitNode app',
    pet: { kind: 'reactor' },
    text: 'Pick your starting point. Ask your AI agent or follow the steps yourself.',
    title: 'Add Forum to {mark}',
  },
  guide: 'guides/forum',
  hero: {
    dock: [
      { Icon: SearchCheck, key: 'similar', tone: 'ps-jade' },
      { Icon: Heart, key: 'points', tone: 'ps-rose' },
      { Icon: Languages, key: 'translate', tone: 'ps-azure' },
      { Icon: ShieldCheck, key: 'moderation', tone: 'ps-amber' },
      { Icon: Blocks, key: 'widgets', tone: 'ps-jade' },
      { Icon: CreditCard, key: 'vip', tone: 'ps-rose' },
    ],
    installLabel: 'Install Forum',
    lead: 'Give members a place to ask questions and find past answers. Your support team can retire a few keyboard shortcuts.',
    lines: ['One forum.', 'Fewer repeats.'],
    live: 'Try the forum',
  },
  included: {
    eyebrow: 'Included with VitNode',
    items: [
      {
        Icon: Globe,
        key: 'seo',
        title: 'Public answers',
        text: 'Search engines can discover public topics through your sitemap.',
      },
      {
        Icon: KeyRound,
        key: 'account',
        title: 'Familiar sign-in',
        text: 'Members can use passkeys or a sign-in provider you enable.',
      },
      {
        Icon: CreditCard,
        key: 'vip',
        title: 'Private boards',
        text: 'Give customers or paid members access by role. Connect Stripe for checkout.',
      },
      {
        Icon: Bell,
        key: 'live',
        title: 'Live replies',
        text: 'Members can follow topics and get updates without wearing out the refresh key.',
      },
      {
        Icon: History,
        key: 'compliance',
        title: 'Activity history',
        text: 'Check previous versions and see which moderator changed a discussion.',
      },
      {
        Icon: CodeXml,
        key: 'agents',
        title: 'Room to customize',
        text: 'Ask your coding agent to add a product field to support topics using the Content Engine.',
      },
    ],
    mark: 'Already connected.',
    title: 'Your app and forum. {mark}',
    text: 'Forum uses the accounts, permissions and search already in your VitNode app.',
  },
  migration: {
    alternativeLabel: 'Separate chat or forum',
    lead: 'A customer asks how to reset a device. Your team replies once. The next customer can find that answer before opening a ticket.',
    mark: 'a break',
    title: 'Give your support inbox {mark}',
    vitnodeLabel: 'VitNode Forum',
    rows: [
      {
        Icon: SearchCheck,
        tone: 'ps-azure',
        criterion: 'Support time',
        alternative: 'The same question lands in different channels.',
        vitnode: 'Related topics appear as members type a question.',
      },
      {
        Icon: Globe,
        tone: 'ps-jade',
        criterion: 'Visibility',
        alternative: 'A good answer in a private chat stays there.',
        vitnode:
          'Publish useful discussions on your domain and keep customer boards private.',
      },
      {
        Icon: KeyRound,
        tone: 'ps-amber',
        criterion: 'Member access',
        alternative: 'New customers may need a second invite and login.',
        vitnode: 'Use the same account and roles as the rest of your app.',
      },
      {
        Icon: Coins,
        tone: 'ps-rose',
        criterion: 'Running costs',
        alternative:
          'A hosted community can mean another monthly subscription.',
        vitnode: 'No VitNode license fee, even as the forum grows.',
      },
    ],
  },
  other: {
    line: 'Turn a great answer into a guide. Your members can comment with the same account.',
    link: 'Explore Blog',
    slug: 'blog',
  },
  pair: {
    cards: [
      {
        collage: {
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
            text: 'Assign a moderator to one subforum or an entire branch without handing over AdminCP keys.',
            title: 'Scoped moderators',
          },
          {
            Icon: ShieldAlert,
            key: 'warnings',
            text: 'Set a limit for warning points and choose how long a suspension lasts.',
            title: 'Warning points & auto-bans',
          },
          {
            Icon: Pin,
            key: 'pin',
            text: 'Require moderator approval on sensitive boards, pin announcements, close solved threads or move misplaced topics.',
            title: 'Keep topics tidy',
          },
        ],
        id: 'moderation',
        lead: 'Let regulars look after their corner of the forum. You choose which boards they can manage.',
        mark: 'Keep the admin keys.',
        title: 'Share the work. {mark}',
        tone: 'light',
      },
      {
        demo: {
          byline: 'Jonas Berg',
          kind: 'reply',
          note: 'Saved translations can be reused by the next reader.',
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
        eyebrow: 'AI translations',
        features: [
          {
            Icon: Languages,
            key: 'translate',
            text: 'VitNode can reuse a saved translation instead of asking the AI again for every reader.',
            title: 'Reuse translations',
          },
          {
            Icon: PenLine,
            key: 'ask',
            text: 'Members highlight a sentence in the composer to proofread, shorten or de-escalate a spicy reply before posting.',
            title: 'Quick Ask in the editor',
          },
          {
            Icon: Gauge,
            key: 'budget',
            text: 'Set a monthly budget and decide how many AI points each member role gets.',
            title: 'Spending limits',
          },
        ],
        id: 'languages',
        lead: 'Try switching the language of this reply. Everyone stays in the same discussion.',
        mark: 'In your language.',
        title: 'One conversation. {mark}',
        tone: 'night',
      },
    ],
    eyebrow: 'Community tools',
    mark: 'Even across languages.',
    text: 'Give moderators the right tools and let members read replies in their own language.',
    title: 'Keep the conversation going. {mark}',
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
      eyebrow: 'For members',
      features: [
        {
          Icon: ArrowUpDown,
          key: 'sort',
          text: 'Sort by popularity or catch up on the latest replies.',
          title: 'Your feed, your way',
        },
        {
          Icon: Heart,
          key: 'points',
          text: 'Give a thank-you more points than a like. Helpful replies can rise to the top.',
          title: 'Reputation from reactions',
        },
        {
          Icon: Link2,
          key: 'seo',
          text: 'Rename a thread without breaking its old link. Unread markers show what’s new.',
          title: 'Pick up where you left off',
        },
      ],
      id: 'members',
      mark: 'The next person finds it.',
      paragraphs: [
        'Bring all the boards a member can access into one feed. Follow a topic to hear back when someone replies.',
        'Keep side conversations together, even when a question about coffee turns into a debate about grinders.',
      ],
      title: 'One member replies. {mark}',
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
      eyebrow: 'For your team',
      features: [
        {
          Icon: GripVertical,
          key: 'tree',
          text: 'Nest boards up to four levels deep. Give each a name, color and icon.',
          title: 'Drag to reorder',
        },
        {
          Icon: Blocks,
          key: 'widgets',
          text: 'Place an announcement above a discussion without shipping new code.',
          title: 'Edit on the page',
        },
        {
          Icon: Hourglass,
          key: 'publish',
          text: 'Review announcements before they go live. Let casual questions through right away.',
          title: 'Rules per board',
        },
      ],
      id: 'owner',
      mark: 'Skip the ticket.',
      paragraphs: [
        'Open a private beta board, move feedback into it and pin the release notes.',
        'Your team can do it in the browser. The developer can finish lunch.',
      ],
      title: 'Rearrange the forum. {mark}',
    },
  ],
  stage: {
    height: { lg: 47.4, sm: 74.86 },
    highlights: [
      {
        Icon: ArrowUpDown,
        caption:
          'Sort by recent activity, new posts or the most popular answers this week.',
        key: 'feed',
        label: 'Feed',
        pieces: ['feedSort', 'feedCard'],
      },
      {
        Icon: ListTree,
        caption:
          'Group related forums so a question about espresso never gets lost in cold brew.',
        key: 'tree',
        label: 'Boards',
        pieces: ['forumTree'],
      },
      {
        Icon: Heart,
        caption:
          'Follow a question, join the discussion or give a helpful answer a few points.',
        key: 'points',
        label: 'Topics',
        pieces: ['topicHeader'],
      },
      {
        Icon: DoorOpen,
        caption:
          'Give each forum its own cover and description. Members follow the ones they care about.',
        key: 'door',
        label: 'Covers',
        pieces: ['forumHeader'],
      },
    ],
    overview:
      'Pick a view to explore the forum, from the first question to the last reply.',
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
}
