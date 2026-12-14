import {
  Blocks,
  CalendarClock,
  ClipboardCheck,
  CodeXml,
  Coins,
  CreditCard,
  Globe,
  History,
  KeyRound,
  Languages,
  LayoutList,
  Link2,
  ListFilter,
  ListTree,
  MessagesSquare,
  Newspaper,
  PanelsTopLeft,
  SmilePlus,
  Sparkles,
  UsersRound,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'

import { aiWindowSource, screenSource } from '@/site/marketing/fragment'
import { REPOSITORY_URL } from '@/site/marketing/links'

import type { Piece, PluginPageContent } from '../types'

/** Whole components of the blog, cut out of 1600x866 captures along their own edges. */
const CUTS = {
  actions: {
    alt: 'The article editor buttons: Back to Articles, Save as draft and Publish.',
    radius: 14,
    rect: { h: 56, w: 448, x: 1140, y: 14 },
    src: screenSource('contentEditor'),
  },
  card: {
    alt: 'An article card from the blog page: a latte photo with a Community label, the title Meet the members, two authors and the date.',
    radius: 26,
    rect: { h: 285, w: 504, x: 1075, y: 292 },
    src: screenSource('blogIndex'),
  },
  form: {
    alt: 'The article editor card with title, friendly URL and content fields. Each field has its own language selector set to English.',
    radius: 16,
    rect: { h: 432, w: 896, x: 303, y: 121 },
    src: screenSource('contentEditor'),
  },
  header: {
    alt: 'The top of an article page: Guides and Community labels, the title Cold brew season is coming, the author, the date and a one minute reading time.',
    radius: 20,
    rect: { h: 355, w: 840, x: 380, y: 195 },
    src: screenSource('blogPost'),
  },
  reactions: {
    alt: 'Two reaction counters under an article: six thumbs up and two surprised faces.',
    radius: 16,
    rect: { h: 62, w: 150, x: 166, y: 502 },
    src: aiWindowSource('translate'),
  },
  search: {
    alt: 'The site search field with its keyboard shortcut.',
    radius: 16,
    rect: { h: 62, w: 344, x: 983, y: 14 },
    src: screenSource('blogIndex'),
  },
  sort: {
    alt: 'The comment order switch: Oldest, Newest and Most points.',
    radius: 16,
    rect: { h: 68, w: 420, x: 1012, y: 652 },
    src: aiWindowSource('translate'),
  },
  table: {
    alt: 'Six rows of the article list in the admin panel: each with a cover, a title, its authors and a Draft or Published status.',
    radius: 16,
    rect: { h: 552, w: 702, x: 350, y: 304 },
    src: screenSource('adminArticles'),
  },
  toc: {
    alt: 'The On this page list of an article, with the section being read marked.',
    radius: 16,
    rect: { h: 150, w: 200, x: 1305, y: 585 },
    src: screenSource('blogPost'),
  },
  translated: {
    alt: 'A line under a text that says it was automatically translated, with a Show original link.',
    radius: 16,
    rect: { h: 58, w: 530, x: 160, y: 418 },
    src: aiWindowSource('translate'),
  },
} satisfies Record<string, FragmentCut>

const piece = (
  id: keyof typeof CUTS,
  place: Omit<Piece, 'cut' | 'id'>,
): Piece => ({ cut: CUTS[id], id, ...place })

export const BLOG_PAGE: PluginPageContent = {
  add: {
    caption: 'Tap Tabby for a second opinion on that draft.',
    firstStep:
      'In AdminCP, open Blog → Categories, then publish your first article.',
    faq: [
      {
        key: 'authors',
        question: 'Can two people share a byline?',
        answer:
          'Yes. Add your co-authors to the same article so everyone gets credit.',
      },
      {
        key: 'drafts',
        question: 'Can I review a post before it goes live?',
        answer:
          'Yes. Save a draft and have an editor review it before publishing.',
      },
      {
        key: 'schedule',
        question: 'Do I have to be online to publish?',
        answer:
          'No. Schedule the article for later. Make sure scheduled jobs are running in your app.',
      },
    ],
    mark: 'Write your first post.',
    pet: { kind: 'knock', perch: CUTS.actions },
    text: 'Start with an AI agent or follow the steps yourself.',
    title: 'Add Blog. {mark}',
  },
  guide: 'guides/blog',
  hero: {
    dock: [
      { Icon: Languages, key: 'i18n', tone: 'ps-azure' },
      { Icon: UsersRound, key: 'coauthors', tone: 'ps-amber' },
      { Icon: ClipboardCheck, key: 'review', tone: 'ps-jade' },
      { Icon: CalendarClock, key: 'schedule', tone: 'ps-rose' },
      { Icon: Blocks, key: 'widgets', tone: 'ps-azure' },
      { Icon: CreditCard, key: 'supporters', tone: 'ps-jade' },
    ],
    installLabel: 'Install Blog',
    lead: 'Write together, translate with AI and publish right inside your app. No more emailing final_final_v7.docx.',
    lines: ['One blog.', 'Many languages.'],
    live: 'Read the blog',
  },
  included: {
    eyebrow: 'Included with VitNode',
    items: [
      {
        Icon: Globe,
        key: 'seo',
        title: 'Local search',
        text: 'Tell search engines which version of an article matches each language.',
      },
      {
        Icon: Link2,
        key: 'redirects',
        title: 'Working bookmarks',
        text: 'Change an article’s address in VitNode and the previous one redirects readers.',
      },
      {
        Icon: CreditCard,
        key: 'paywall',
        title: 'Members-only posts',
        text: 'Limit categories by role and connect Stripe for paid memberships.',
      },
      {
        Icon: KeyRound,
        key: 'sso',
        title: 'Familiar sign-in',
        text: 'Readers can use passkeys or a sign-in provider you enable.',
      },
      {
        Icon: History,
        key: 'history',
        title: 'A way back',
        text: 'Review changes and restore an earlier draft when yesterday’s headline was better.',
      },
      {
        Icon: CodeXml,
        key: 'agents',
        title: 'Custom fields',
        text: 'Ask your coding agent to add a recipe card or a product link using the Content Engine.',
      },
    ],
    mark: 'Already connected.',
    title: 'Your app and blog. {mark}',
    text: 'Blog uses the same accounts, permissions and search as the rest of your app.',
  },
  migration: {
    alternativeLabel: 'Separate publishing tools',
    lead: 'A reader finds your guide, asks a question and tries the feature. They never have to leave your site or create a second account.',
    mark: 'your site',
    title: 'Keep readers on {mark}',
    vitnodeLabel: 'VitNode Blog',
    rows: [
      {
        Icon: UsersRound,
        tone: 'ps-azure',
        criterion: 'Reader access',
        alternative: 'Your blog may ask customers to sign up again to comment.',
        vitnode: 'Signed-in customers can join the discussion straight away.',
      },
      {
        Icon: Globe,
        tone: 'ps-jade',
        criterion: 'Discovery',
        alternative: 'Your best guides may be missing from app search.',
        vitnode:
          'Published stories appear in site search and get a link for each language.',
      },
      {
        Icon: Languages,
        tone: 'ps-amber',
        criterion: 'Editorial time',
        alternative:
          'Editors copy updates between documents and translation tools.',
        vitnode: 'Work in one draft and use AI to fill missing translations.',
      },
      {
        Icon: Coins,
        tone: 'ps-rose',
        criterion: 'Running costs',
        alternative:
          'A separate CMS can mean hosting, seats and paid extensions.',
        vitnode: 'No VitNode license fee per editor or article.',
      },
    ],
  },
  other: {
    line: 'Give readers a place to ask the questions that deserve a whole thread.',
    link: 'Explore Forum',
    slug: 'forum',
  },
  pair: {
    cards: [
      {
        collage: {
          height: { lg: 48.5, sm: 84 },
          pieces: [
            piece('header', {
              lg: { w: 80, x: 10, y: 0 },
              sm: { w: 100, x: 0, y: 0 },
              z: 1,
            }),
            piece('translated', {
              lg: { w: 60, x: 0, y: 30.3 },
              sm: { w: 96, x: 0, y: 41 },
              z: 3,
            }),
            piece('reactions', {
              lg: { w: 20, x: 0, y: 39.4 },
              sm: { w: 36, x: 0, y: 54 },
              z: 2,
            }),
            piece('sort', {
              lg: { w: 58, x: 24, y: 38.8 },
              sm: { w: 78, x: 22, y: 70.5 },
              z: 2,
            }),
          ],
        },
        eyebrow: 'Under every article',
        features: [
          {
            Icon: MessagesSquare,
            key: 'comments',
            text: 'Highlight a sentence and quote it in a reply. Even a long debate keeps its context.',
            title: 'Quote a passage',
          },
          {
            Icon: SmilePlus,
            key: 'reactions',
            text: 'Sort by reaction points and review changes to edited comments.',
            title: 'Helpful replies first',
          },
          {
            Icon: Languages,
            key: 'translated',
            text: 'Comments stay together across translations of the same story.',
            title: 'One discussion',
          },
        ],
        id: 'talk',
        lead: 'Readers can ask a follow-up right under the story with their existing account.',
        mark: 'Same login.',
        title: 'New comments. {mark}',
        tone: 'night',
      },
      {
        demo: {
          byline: 'Guides',
          kind: 'article',
          note: 'Each translation has its own address. Try a different language.',
          switchLabel: 'Article language',
          variants: [
            {
              code: 'en',
              label: 'EN',
              excerpt:
                'Twelve hours in the fridge and a coarse grind. Here is the recipe, and a challenge for the weekend.',
              path: '/blog/article/cold-brew-season',
              text: 'Cold brew season is coming',
            },
            {
              code: 'pl',
              label: 'PL',
              excerpt:
                'Dwanaście godzin w lodówce i grube mielenie. Oto przepis i wyzwanie na weekend.',
              path: '/pl/blog/artykul/sezon-cold-brew',
              text: 'Nadchodzi sezon na cold brew',
            },
            {
              code: 'de',
              label: 'DE',
              excerpt:
                'Zwölf Stunden im Kühlschrank und ein grober Mahlgrad. Hier ist das Rezept und eine Aufgabe fürs Wochenende.',
              path: '/de/blog/article/cold-brew-saison',
              text: 'Die Cold-Brew-Saison beginnt',
            },
          ],
        },
        eyebrow: 'Languages and AI',
        features: [
          {
            Icon: Languages,
            key: 'fields',
            text: 'Edit the title, address, body and cover description for each language.',
            title: 'Local details',
          },
          {
            Icon: Sparkles,
            key: 'fill',
            text: 'Fill in missing translations or refresh outdated ones while keeping the formatting.',
            title: 'AI translation',
          },
          {
            Icon: ClipboardCheck,
            key: 'budget',
            text: 'Choose a monthly AI budget and set an allowance for each role.',
            title: 'Spending limits',
          },
        ],
        id: 'languages',
        lead: 'Keep every version in the same draft. Readers can share a link in their own language.',
        mark: 'Share it locally.',
        title: 'Write it once. {mark}',
        tone: 'light',
      },
    ],
    eyebrow: 'After you hit publish',
    mark: 'In more languages.',
    text: 'A guide can start a discussion in English, Polish and German without splitting your audience.',
    title: 'One conversation. {mark}',
  },
  source: `${REPOSITORY_URL}/tree/canary/plugins/blog`,
  splits: [
    {
      collage: {
        height: { lg: 77, sm: 103 },
        pieces: [
          piece('header', {
            lg: { w: 92, x: 0, y: 4 },
            sm: { w: 100, x: 0, y: 13 },
            z: 1,
          }),
          piece('card', {
            lg: { w: 62, x: 38, y: 41.5 },
            sm: { w: 86, x: 14, y: 53.5 },
            z: 3,
          }),
          piece('toc', { lg: { w: 27, x: 3, y: 50 }, z: 2 }),
          piece('search', {
            lg: { w: 40, x: 60, y: 0 },
            sm: { w: 60, x: 40, y: 0 },
            z: 4,
          }),
        ],
      },
      eyebrow: 'For readers',
      features: [
        {
          Icon: Newspaper,
          key: 'newest',
          text: 'Your six newest stories lead the page with their cover images.',
          title: 'Latest stories',
        },
        {
          Icon: ListTree,
          key: 'contents',
          text: 'Show reading time and let readers jump straight to a section.',
          title: 'On this page',
        },
        {
          Icon: Blocks,
          key: 'widgets',
          text: 'Add a product link below a guide without asking a developer.',
          title: 'Custom widgets',
        },
      ],
      id: 'readers',
      mark: 'Right in your app.',
      paragraphs: [
        'A reader looking for help can find your guides in the same search they already use.',
        'After the last paragraph, give them a useful next step. A setup guide could link straight to the feature it explains.',
      ],
      title: 'A place for your stories. {mark}',
    },
    {
      collage: {
        height: { lg: 74, sm: 124 },
        pieces: [
          piece('actions', {
            lg: { w: 58, x: 40, y: 0 },
            sm: { w: 88, x: 12, y: 0 },
            z: 3,
          }),
          piece('table', {
            lg: { w: 72, x: 0, y: 9 },
            sm: { w: 100, x: 0, y: 14 },
            z: 1,
          }),
          piece('form', {
            lg: { w: 68, x: 32, y: 40 },
            overlay: 'coauthors',
            sm: { w: 92, x: 8, y: 80 },
            z: 2,
          }),
        ],
      },
      eyebrow: 'For editorial teams',
      features: [
        {
          Icon: UsersRound,
          key: 'together',
          text: 'See where teammates are working and let the editor save your draft.',
          title: 'Live cursors',
        },
        {
          Icon: CalendarClock,
          key: 'schedule',
          text: 'Check the mobile preview, share a private link and schedule publication.',
          title: 'Preview and schedule',
        },
        {
          Icon: ListFilter,
          key: 'list',
          text: 'Reuse a post as a new draft or restore an earlier version.',
          title: 'Draft history',
        },
      ],
      id: 'writers',
      mark: 'One draft.',
      paragraphs: [
        'Write, translate and review together. Check the cover description and missing languages before publishing.',
        'Regretting that 2 a.m. edit? Roll back to yesterday’s version.',
      ],
      title: 'Two writers. {mark}',
    },
  ],
  stage: {
    height: { lg: 42, sm: 76 },
    highlights: [
      {
        Icon: PanelsTopLeft,
        caption:
          'Show who wrote the story, how long it takes to read and how to jump to a section.',
        key: 'article',
        label: 'Article',
        pieces: ['header', 'toc'],
      },
      {
        Icon: Newspaper,
        caption:
          'The newest stories get the front page. Search keeps the rest within reach.',
        key: 'front',
        label: 'Feed',
        pieces: ['card', 'search'],
      },
      {
        Icon: Languages,
        caption:
          'Edit the headline, address and story in each language without leaving the draft.',
        key: 'editor',
        label: 'Editor',
        pieces: ['form'],
      },
      {
        Icon: LayoutList,
        caption:
          'See what’s still a draft, what’s scheduled and what readers can see now.',
        key: 'list',
        label: 'Posts',
        pieces: ['table'],
      },
    ],
    overview:
      'Pick a view to follow a story from the editor to the front page.',
    pieces: [
      piece('header', {
        depth: 6,
        lg: { w: 46, x: 27, y: 0 },
        sm: { w: 100, x: 0, y: 0 },
        z: 1,
      }),
      piece('table', { depth: 10, lg: { w: 34, x: 66, y: 14 }, z: 2 }),
      piece('card', {
        depth: 14,
        lg: { w: 30, x: 0, y: 6 },
        sm: { w: 70, x: 30, y: 35 },
        z: 3,
      }),
      piece('form', { depth: 18, lg: { w: 40, x: 14, y: 21 }, z: 4 }),
      piece('toc', {
        depth: 22,
        lg: { w: 11, x: 55, y: 27 },
        sm: { w: 32, x: 0, y: 47 },
        z: 5,
      }),
      piece('search', {
        depth: 20,
        lg: { w: 19, x: 3, y: 0.5 },
        sm: { w: 44, x: 0, y: 36 },
        z: 5,
      }),
    ],
  },
}
