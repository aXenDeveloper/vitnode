import { ArrowsDownUpIcon } from '@vitnode/core/icons/arrows-down-up'
import { CoinsIcon } from '@vitnode/core/icons/coins'
import { DoorOpenIcon } from '@vitnode/core/icons/door-open'
import { GaugeIcon } from '@vitnode/core/icons/gauge'
import { GlobeIcon } from '@vitnode/core/icons/globe'
import { HeartIcon } from '@vitnode/core/icons/heart'
import { KeyIcon } from '@vitnode/core/icons/key'
import { MagnifyingGlassIcon } from '@vitnode/core/icons/magnifying-glass'
import { PencilLineIcon } from '@vitnode/core/icons/pencil-line'
import { PushPinIcon } from '@vitnode/core/icons/push-pin'
import { ShieldCheckIcon } from '@vitnode/core/icons/shield-check'
import { ShieldWarningIcon } from '@vitnode/core/icons/shield-warning'
import { TranslateIcon } from '@vitnode/core/icons/translate'
import { TreeStructureIcon } from '@vitnode/core/icons/tree-structure'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { Translator } from '@/site/marketing/messages'

import { screenSource } from '@/site/marketing/fragment'
import { REPOSITORY_URL } from '@/site/marketing/links'

import type { Piece, PluginPageContent } from '../types'

import { marked } from '../parts'

/** Whole components of the forum, cut out of 1600x866 captures along their own edges. */
const CUTS = {
  adminNav: {
    radius: 20,
    rect: { h: 316, w: 300, x: 10, y: 96 },
    src: screenSource('adminForums'),
  },
  feedCard: {
    radius: 22,
    rect: { h: 236, w: 1130, x: 20, y: 345 },
    src: screenSource('forumFeed'),
  },
  feedSort: {
    radius: 20,
    rect: { h: 130, w: 544, x: 0, y: 206 },
    src: screenSource('forumFeed'),
  },
  forumHeader: {
    radius: 24,
    rect: { h: 462, w: 1240, x: 180, y: 206 },
    src: screenSource('forumPage'),
  },
  forumTree: {
    radius: 22,
    rect: { h: 724, w: 400, x: 1180, y: 140 },
    src: screenSource('forumFeed'),
  },
  roles: {
    radius: 12,
    rect: { h: 282, w: 608, x: 302, y: 178 },
    src: screenSource('roles'),
  },
  topicHeader: {
    radius: 38,
    rect: { h: 333, w: 1242, x: 179, y: 203 },
    src: screenSource('forumTopic'),
    tab: { h: 12, w: 84, x: 223, y: 192 },
  },
} satisfies Record<string, Omit<FragmentCut, 'alt'>>

/** The forum page's copy, fragments and collages; `t` reads `site.plugins.forum`. */
export const forumPage = (t: Translator): PluginPageContent => {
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
          key: 'accounts',
          question: t('add.faq.accounts.question'),
          answer: t('add.faq.accounts.answer'),
        },
        {
          key: 'private',
          question: t('add.faq.private.question'),
          answer: t('add.faq.private.answer'),
        },
        {
          key: 'ai',
          question: t('add.faq.ai.question'),
          answer: t('add.faq.ai.answer'),
        },
      ],
      pet: { kind: 'reactor' },
      text: t('add.text'),
      title: marked(t, 'add.title'),
    },
    guide: 'guides/forum',
    hero: {
      installLabel: t('hero.install'),
      lead: t('hero.lead'),
      lines: [t('hero.line1'), t('hero.line2')],
      live: t('hero.live'),
    },
    included: {
      items: (
        ['seo', 'account', 'vip', 'live', 'compliance', 'agents'] as const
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
      rows: [MagnifyingGlassIcon, GlobeIcon, KeyIcon, CoinsIcon].map(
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
          eyebrow: t('pair.cards.moderation.eyebrow'),
          features: [
            {
              Icon: ShieldCheckIcon,
              key: 'scope',
              text: t('pair.cards.moderation.features.scope.text'),
              title: t('pair.cards.moderation.features.scope.title'),
            },
            {
              Icon: ShieldWarningIcon,
              key: 'warnings',
              text: t('pair.cards.moderation.features.warnings.text'),
              title: t('pair.cards.moderation.features.warnings.title'),
            },
            {
              Icon: PushPinIcon,
              key: 'pin',
              text: t('pair.cards.moderation.features.pin.text'),
              title: t('pair.cards.moderation.features.pin.title'),
            },
          ],
          id: 'moderation',
          lead: t('pair.cards.moderation.lead'),
          title: marked(t, 'pair.cards.moderation.title'),
          tone: 'light',
        },
        {
          demo: {
            byline: 'Jonas Berg',
            kind: 'reply',
            note: t('pair.cards.languages.demo.note'),
            switchLabel: t('pair.cards.languages.demo.switch'),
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
          eyebrow: t('pair.cards.languages.eyebrow'),
          features: [
            {
              Icon: TranslateIcon,
              key: 'translate',
              text: t('pair.cards.languages.features.translate.text'),
              title: t('pair.cards.languages.features.translate.title'),
            },
            {
              Icon: PencilLineIcon,
              key: 'ask',
              text: t('pair.cards.languages.features.ask.text'),
              title: t('pair.cards.languages.features.ask.title'),
            },
            {
              Icon: GaugeIcon,
              key: 'budget',
              text: t('pair.cards.languages.features.budget.text'),
              title: t('pair.cards.languages.features.budget.title'),
            },
          ],
          id: 'languages',
          lead: t('pair.cards.languages.lead'),
          title: marked(t, 'pair.cards.languages.title'),
          tone: 'dark',
        },
      ],
      eyebrow: t('pair.eyebrow'),
      text: t('pair.text'),
      title: marked(t, 'pair.title'),
    },
    source: `${REPOSITORY_URL}/tree/canary/plugins/forum`,
    stage: {
      height: { lg: 47.4, sm: 74.86 },
      highlights: [
        {
          Icon: ArrowsDownUpIcon,
          caption: t('stage.highlights.feed.caption'),
          key: 'feed',
          label: t('stage.highlights.feed.label'),
          pieces: ['feedSort', 'feedCard'],
        },
        {
          Icon: TreeStructureIcon,
          caption: t('stage.highlights.tree.caption'),
          key: 'tree',
          label: t('stage.highlights.tree.label'),
          pieces: ['forumTree'],
        },
        {
          Icon: HeartIcon,
          caption: t('stage.highlights.points.caption'),
          key: 'points',
          label: t('stage.highlights.points.label'),
          pieces: ['topicHeader'],
        },
        {
          Icon: DoorOpenIcon,
          caption: t('stage.highlights.door.caption'),
          key: 'door',
          label: t('stage.highlights.door.label'),
          pieces: ['forumHeader'],
        },
      ],
      overview: t('stage.overview'),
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
}
