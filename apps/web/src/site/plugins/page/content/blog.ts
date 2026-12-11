// Every claim here was checked against plugins/blog/src/content/*,
// plugins/blog/src/views/admin/article/editor (AI review), the Content
// Engine's delivery (localized slugs, hreflang) and
// apps/web/content/docs/guides/blog.mdx.
import {
  CalendarClock,
  ClipboardCheck,
  FilePen,
  Globe,
  KeyRound,
  Languages,
  LayoutList,
  Link2,
  ListFilter,
  ListTree,
  MessagesSquare,
  Newspaper,
  PanelsTopLeft,
  Search,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  Users,
  UsersRound,
} from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'

import { aiWindowSource, screenSource } from '@/site/marketing/fragment'
import { REPOSITORY_URL } from '@/site/marketing/links'
import { SCREENS } from '@/site/marketing/screens'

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
    caption:
      'Press Tabby to swat another rejected draft off the desk. The plugin keeps the last 20 versions of yours.',
    configSnippet: `// vitnode.config.ts
plugins: [blogPlugin()]
// vitnode.api.config.ts
plugins: [blogApiPlugin()]`,
    faq: [
      {
        answer:
          'Yes. This site runs the same plugin right now. Open the blog here to read an article, its threaded comments and table of contents before installing anything.',
        key: 'try',
        question: 'Can I try it first?',
      },
      {
        answer:
          'The plugin is open source under the MIT licence, so you can fork it or have your AI agent build on it. Reader accounts live in VitNode itself, and removing the blog leaves every account and role untouched.',
        key: 'change',
        question: 'Can I change it, or take it out later?',
      },
    ],
    mark: 'Add it',
    package: '@vitnode/blog@canary',
    pet: { kind: 'knock', perch: CUTS.actions },
    text: 'Install the package, add two lines to your config and run a migration — or hand the whole job to your AI agent with one prompt.',
    title: 'On npm today. {mark} to your app.',
  },
  comparison: {
    alternativeLabel: 'WordPress, Ghost or Substack',
    eyebrow: 'Why switch',
    lead: 'Standalone CMS platforms force a second login for comments, brittle translation plugins, and extra monthly bills. @vitnode/blog shares your app, accounts and database.',
    mark: 'without a second CMS',
    rows: [
      {
        alternative:
          'Disqus embeds or a separate reader account nobody creates',
        criterion: 'Reader accounts & comments',
        vitnode:
          'Readers comment, react and follow with the account they already use on your site',
      },
      {
        alternative:
          'Paid multilingual plugins duplicating posts and breaking URLs',
        criterion: 'Multi-language & SEO',
        vitnode:
          'Per-field language switch, localised slugs, hreflang tags and AI “Translate missing fields” built in',
      },
      {
        alternative:
          'Copy-pasting drafts into Google Docs or ChatGPT for feedback',
        criterion: 'Editorial workflow',
        vitnode:
          'Live co-author cursors, 20 saved revisions, signed preview links and built-in AI article review',
      },
      {
        alternative:
          'PHP themes or rigid hosted templates you cannot deeply extend',
        criterion: 'Customisation',
        vitnode:
          'TypeScript + React + Drizzle source code your team or AI coding agent can modify cleanly',
      },
      {
        alternative:
          'Per-tier hosting fees or 5–10% platform cuts on paid posts',
        criterion: 'Licence & revenue cut',
        vitnode: '$0 licence under MIT · 0% revenue cut',
      },
    ],
    title: 'Editorial publishing, {mark}.',
    vitnodeLabel: '@vitnode/blog',
  },
  guide: 'guides/blog',
  hero: {
    lead: 'Skip the separate CMS and the comment section nobody signs in to. Drafts, co-authors editing at once, an AI review before you publish and a translation for every field all run inside your VitNode app, where readers already have an account to comment and follow with.',
    lines: ['The blog is ready.', 'The article is {mark}'],
    live: 'See it on this site',
    mark: 'your job.',
  },
  included: {
    items: [
      {
        Icon: Globe,
        key: 'seo',
        text: 'Each article ships with a title, a description, a share image from its cover and a sitemap entry.',
        title: 'Ready for search engines',
      },
      {
        Icon: Languages,
        key: 'languages',
        text: 'Each translation has its own address, and search engines are told which language is which.',
        title: 'An address per language',
      },
      {
        Icon: Link2,
        key: 'redirects',
        text: 'Rename an article and the old address sends readers to the new one.',
        title: 'Old addresses keep working',
      },
      {
        Icon: KeyRound,
        key: 'account',
        text: 'Readers comment and react with the account they already use on your site.',
        title: 'One account',
      },
      {
        Icon: ShieldCheck,
        key: 'moderation',
        text: 'A reported article or comment lands with your moderators, who can hide it.',
        title: 'Moderation',
      },
      {
        Icon: Users,
        key: 'roles',
        text: 'Each category decides who can read it. Staff permissions decide who writes.',
        title: 'Roles',
      },
    ],
    mark: 'come with it',
    text: 'The blog stands on the same base as every VitNode plugin, so nobody has to set these up.',
    title: 'Search engines, accounts and moderation {mark}.',
  },
  other: {
    line: 'Want discussions next to the articles? The forum plugin uses the same accounts, so nobody signs up twice.',
    link: 'See the forum plugin',
    slug: 'forum',
  },
  pair: {
    cards: [
      {
        collage: {
          // From 64rem up about as tall as the language card beside it.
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
            Icon: SmilePlus,
            key: 'reactions',
            text: 'One press says it was good. The counts stand under the article and under every comment.',
            title: 'Reactions',
          },
          {
            Icon: MessagesSquare,
            key: 'comments',
            text: 'Replies nest under the comment they answer. Readers sort the lot by oldest, newest or most points.',
            title: 'Threaded comments',
          },
          {
            Icon: Languages,
            key: 'translated',
            text: 'With AI set up, a comment written in one language shows up translated. Show original brings back what was written.',
            title: 'In the reader’s language',
          },
        ],
        id: 'talk',
        lead: 'Reactions, sharing, following and threaded comments sit under each article. Readers use the account they already have on your site.',
        mark: 'opinions',
        title: 'Readers will have {mark}. There is a place for them.',
        tone: 'night',
      },
      {
        demo: {
          byline: 'Guides',
          kind: 'article',
          note: 'Each language gets its own address and hreflang tag.',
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
              path: '/pl/blog/article/sezon-cold-brew',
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
            text: 'Title, address, text and cover description each keep their own translation.',
            title: 'A switch on every field',
          },
          {
            Icon: Sparkles,
            key: 'fill',
            text: 'With AI set up, Translate missing fields fills in a language and keeps the formatting.',
            title: 'Translate the rest',
          },
          {
            Icon: ClipboardCheck,
            key: 'review',
            text: 'AI review lists what is worth fixing in clarity, completeness, structure and tone.',
            title: 'A second opinion',
          },
        ],
        id: 'languages',
        lead: 'The title, the address, the text and the cover description each have a language switch, and each translation gets its own address. A language you have not written yet shows the default one.',
        mark: 'every language',
        title: 'Write it once. Publish it in {mark}.',
        tone: 'night',
      },
    ],
    eyebrow: 'After you publish',
    mark: 'in every language',
    text: 'Readers answer under the article, and each of them reads it in their own language.',
    title: 'Talked about, {mark}.',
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
          text: 'The latest article leads with its cover, its categories and its authors. Every category has a page of its own.',
          title: 'Newest first',
        },
        {
          Icon: ListTree,
          key: 'contents',
          text: 'On this page lists the headings and marks the part being read.',
          title: 'A table of contents',
        },
        {
          Icon: Search,
          key: 'search',
          text: 'Every published article lands in the site search, including the one from last spring you only half remember.',
          title: 'Search',
        },
      ],
      id: 'readers',
      mark: 'organised',
      paragraphs: [
        'The blog page and the article pages come with the plugin. The newest article takes the large cover and the older ones line up behind it.',
        'Above each article stand the categories, the authors, the date and the reading time. The reading time is honest, even when the answer is one minute.',
      ],
      title: 'A front page that makes you look {mark}.',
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
      eyebrow: 'For writers',
      features: [
        {
          Icon: CalendarClock,
          key: 'schedule',
          text: 'Pick a date and close the laptop. The article goes out on its own.',
          title: 'Publish later',
        },
        {
          Icon: UsersRound,
          key: 'together',
          text: 'Co-authors edit one article at the same time and see each other’s cursor, like Ewa and Piotr here.',
          title: 'Write together',
        },
        {
          Icon: ListFilter,
          key: 'list',
          text: 'Search by title, filter by status or visibility. The draft you forgot about is one filter away.',
          title: 'One list of everything',
        },
      ],
      id: 'writers',
      mark: 'drafts',
      paragraphs: [
        'Every article lives in one list in the admin panel, with its authors and its status. A draft stays out of readers’ sight until you publish it or schedule it for later.',
        'A private preview link shows a draft before readers get it. The plugin also keeps the last 20 saved versions of each article, for the morning after a bold edit.',
      ],
      title: 'Drafts stay {mark} until you say so.',
    },
  ],
  stage: {
    height: { lg: 42, sm: 76 },
    highlights: [
      {
        Icon: PanelsTopLeft,
        caption:
          'Categories, authors, the date and the reading time on top, and On this page beside the text.',
        key: 'article',
        label: 'Article page',
        pieces: ['header', 'toc'],
      },
      {
        Icon: Newspaper,
        caption:
          'The newest article leads with its cover, and every article turns up in the site search.',
        key: 'front',
        label: 'Front page',
        pieces: ['card', 'search'],
      },
      {
        Icon: Languages,
        caption:
          'Title, address, text and cover description each have their own language switch.',
        key: 'editor',
        label: 'Language editor',
        pieces: ['form'],
      },
      {
        Icon: LayoutList,
        caption:
          'Drafts and published articles in one list, with their authors and their status.',
        key: 'list',
        label: 'Article list',
        pieces: ['table'],
      },
    ],
    overview:
      'Real pieces of the blog running on this site. Pick one to bring it forward.',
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
      piece('search', { depth: 20, lg: { w: 19, x: 3, y: 0.5 }, z: 5 }),
    ],
  },
  strip: {
    eyebrow: 'Every screen of the blog',
    shots: [
      {
        Icon: Newspaper,
        key: 'index',
        label: 'Front page',
        line: 'The newest article takes the big cover and the rest line up behind it. The only thing left to decide is what to write.',
        screen: SCREENS.blogIndex,
        title: 'A front page that sorts itself.',
      },
      {
        Icon: PanelsTopLeft,
        key: 'post',
        label: 'Article',
        line: 'Categories, authors, the date and an honest reading time on top. Comments and reactions underneath, for readers with opinions.',
        screen: SCREENS.blogPost,
        title: 'Article pages built for reading.',
      },
      {
        Icon: LayoutList,
        key: 'articles',
        label: 'Articles',
        line: 'Drafts and published side by side, with search and filters for the day there are ninety of them.',
        screen: SCREENS.adminArticles,
        title: 'Every article in one list.',
      },
      {
        Icon: FilePen,
        key: 'editor',
        label: 'Editor',
        line: 'The title, the address and the text each keep a translation per language. The cover image gets its alt text too.',
        screen: SCREENS.contentEditor,
        title: 'An editor with a language switch.',
      },
    ],
  },
}
