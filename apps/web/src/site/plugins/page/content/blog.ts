import { ChatsIcon } from '@vitnode/core/icons/chats'
import { ClipboardTextIcon } from '@vitnode/core/icons/clipboard-text'
import { CoinsIcon } from '@vitnode/core/icons/coins'
import { GlobeIcon } from '@vitnode/core/icons/globe'
import { LayoutIcon } from '@vitnode/core/icons/layout'
import { ListDashesIcon } from '@vitnode/core/icons/list-dashes'
import { NewspaperIcon } from '@vitnode/core/icons/newspaper'
import { SmileyStickerIcon } from '@vitnode/core/icons/smiley-sticker'
import { TranslateIcon } from '@vitnode/core/icons/translate'
import { UsersIcon } from '@vitnode/core/icons/users'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { Translator } from '@/site/marketing/messages'

import { aiWindowSource, screenSource } from '@/site/marketing/fragment'
import { REPOSITORY_URL } from '@/site/marketing/links'

import type { Piece, PluginPageContent } from '../types'

import { marked } from '../parts'

/** Whole components of the blog, cut out of 1600x866 captures along their own edges. */
const CUTS = {
  actions: {
    radius: 14,
    rect: { h: 56, w: 448, x: 1140, y: 14 },
    src: screenSource('contentEditor'),
  },
  card: {
    radius: 26,
    rect: { h: 285, w: 504, x: 1075, y: 292 },
    src: screenSource('blogIndex'),
  },
  form: {
    radius: 16,
    rect: { h: 432, w: 896, x: 303, y: 121 },
    src: screenSource('contentEditor'),
  },
  header: {
    radius: 20,
    rect: { h: 355, w: 840, x: 380, y: 195 },
    src: screenSource('blogPost'),
  },
  reactions: {
    radius: 16,
    rect: { h: 62, w: 150, x: 166, y: 502 },
    src: aiWindowSource('translate'),
  },
  search: {
    radius: 16,
    rect: { h: 62, w: 344, x: 983, y: 14 },
    src: screenSource('blogIndex'),
  },
  sort: {
    radius: 16,
    rect: { h: 68, w: 420, x: 1012, y: 652 },
    src: aiWindowSource('translate'),
  },
  table: {
    radius: 16,
    rect: { h: 552, w: 702, x: 350, y: 304 },
    src: screenSource('adminArticles'),
  },
  toc: {
    radius: 16,
    rect: { h: 150, w: 200, x: 1305, y: 585 },
    src: screenSource('blogPost'),
  },
  translated: {
    radius: 16,
    rect: { h: 58, w: 530, x: 160, y: 418 },
    src: aiWindowSource('translate'),
  },
} satisfies Record<string, Omit<FragmentCut, 'alt'>>

/** The blog page's copy, fragments and collages; `t` reads `site.plugins.blog`. */
export const blogPage = (t: Translator): PluginPageContent => {
  const cut = (id: keyof typeof CUTS): FragmentCut => ({
    ...CUTS[id],
    alt: t(`cuts.${id}`),
  })
  const piece = (
    id: keyof typeof CUTS,
    place: Omit<Piece, 'cut' | 'id'>,
  ): Piece => ({ cut: cut(id), id, ...place })

  return {
    add: {
      caption: t('add.caption'),
      firstStep: t('add.first_step'),
      faq: [
        {
          key: 'authors',
          question: t('add.faq.authors.question'),
          answer: t('add.faq.authors.answer'),
        },
        {
          key: 'drafts',
          question: t('add.faq.drafts.question'),
          answer: t('add.faq.drafts.answer'),
        },
        {
          key: 'schedule',
          question: t('add.faq.schedule.question'),
          answer: t('add.faq.schedule.answer'),
        },
      ],
      pet: { kind: 'knock', perch: cut('actions') },
      text: t('add.text'),
      title: marked(t, 'add.title'),
    },
    guide: 'guides/blog',
    hero: {
      installLabel: t('hero.install'),
      lead: t('hero.lead'),
      lines: [t('hero.line1'), t('hero.line2')],
      live: t('hero.live'),
    },
    included: {
      items: (
        ['seo', 'redirects', 'paywall', 'sso', 'history', 'agents'] as const
      ).map((key) => ({
        key,
        title: t(`included.items.${key}.title`),
        text: t(`included.items.${key}.text`),
      })),
      title: t('included.title'),
      text: t('included.text'),
    },
    migration: {
      alternativeLabel: t('migration.alternative'),
      lead: t('migration.lead'),
      title: marked(t, 'migration.title'),
      vitnodeLabel: t('migration.vitnode'),
      rows: [UsersIcon, GlobeIcon, TranslateIcon, CoinsIcon].map(
        (Icon, index) => ({
          Icon,
          criterion: t(`migration.rows.${index}.criterion`),
          alternative: t(`migration.rows.${index}.alternative`),
          vitnode: t(`migration.rows.${index}.vitnode`),
        }),
      ),
    },
    other: {
      line: t('other.line'),
      link: t('other.link'),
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
          eyebrow: t('pair.cards.talk.eyebrow'),
          features: [
            {
              Icon: ChatsIcon,
              key: 'comments',
              text: t('pair.cards.talk.features.comments.text'),
              title: t('pair.cards.talk.features.comments.title'),
            },
            {
              Icon: SmileyStickerIcon,
              key: 'reactions',
              text: t('pair.cards.talk.features.reactions.text'),
              title: t('pair.cards.talk.features.reactions.title'),
            },
            {
              Icon: TranslateIcon,
              key: 'translated',
              text: t('pair.cards.talk.features.translated.text'),
              title: t('pair.cards.talk.features.translated.title'),
            },
          ],
          id: 'talk',
          lead: t('pair.cards.talk.lead'),
          title: marked(t, 'pair.cards.talk.title'),
          tone: 'dark',
        },
        {
          demo: {
            byline: t('pair.cards.languages.demo.byline'),
            kind: 'article',
            note: t('pair.cards.languages.demo.note'),
            switchLabel: t('pair.cards.languages.demo.switch'),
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
          eyebrow: t('pair.cards.languages.eyebrow'),
          features: [
            {
              Icon: TranslateIcon,
              key: 'fields',
              text: t('pair.cards.languages.features.fields.text'),
              title: t('pair.cards.languages.features.fields.title'),
            },
            {
              Icon: TranslateIcon,
              key: 'fill',
              text: t('pair.cards.languages.features.fill.text'),
              title: t('pair.cards.languages.features.fill.title'),
            },
            {
              Icon: ClipboardTextIcon,
              key: 'budget',
              text: t('pair.cards.languages.features.budget.text'),
              title: t('pair.cards.languages.features.budget.title'),
            },
          ],
          id: 'languages',
          lead: t('pair.cards.languages.lead'),
          title: marked(t, 'pair.cards.languages.title'),
          tone: 'light',
        },
      ],
      eyebrow: t('pair.eyebrow'),
      text: t('pair.text'),
      title: marked(t, 'pair.title'),
    },
    source: `${REPOSITORY_URL}/tree/canary/plugins/blog`,
    stage: {
      height: { lg: 42, sm: 83 },
      highlights: [
        {
          Icon: LayoutIcon,
          caption: t('stage.highlights.article.caption'),
          key: 'article',
          label: t('stage.highlights.article.label'),
          pieces: ['header', 'toc'],
        },
        {
          Icon: NewspaperIcon,
          caption: t('stage.highlights.front.caption'),
          key: 'front',
          label: t('stage.highlights.front.label'),
          pieces: ['card', 'search'],
        },
        {
          Icon: TranslateIcon,
          caption: t('stage.highlights.editor.caption'),
          key: 'editor',
          label: t('stage.highlights.editor.label'),
          pieces: ['form'],
        },
        {
          Icon: ListDashesIcon,
          caption: t('stage.highlights.list.caption'),
          key: 'list',
          label: t('stage.highlights.list.label'),
          pieces: ['table'],
        },
      ],
      overview: t('stage.overview'),
      pieces: [
        piece('header', {
          depth: 6,
          lg: { w: 42, x: 29, y: 0 },
          sm: { w: 100, x: 0, y: 0 },
          z: 1,
        }),
        piece('table', { depth: 10, lg: { w: 27, x: 73, y: 10 }, z: 2 }),
        piece('card', {
          depth: 14,
          lg: { w: 27, x: 0, y: 9 },
          sm: { w: 65, x: 35, y: 46 },
          z: 3,
        }),
        piece('form', { depth: 18, lg: { w: 42, x: 29, y: 20 }, z: 4 }),
        piece('toc', {
          depth: 22,
          lg: { w: 16, x: 11, y: 27 },
          sm: { w: 32, x: 0, y: 56 },
          z: 5,
        }),
        piece('search', {
          depth: 20,
          lg: { w: 21, x: 6, y: 3 },
          sm: { w: 32, x: 0, y: 46 },
          z: 5,
        }),
      ],
    },
  }
}
