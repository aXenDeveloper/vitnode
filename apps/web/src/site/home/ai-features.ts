import type { PhosphorIcon } from '@vitnode/core/components/ui/phosphor'

import { ClipboardTextIcon } from '@vitnode/core/icons/clipboard-text'
import { InfinityIcon } from '@vitnode/core/icons/infinity'
import { PencilLineIcon } from '@vitnode/core/icons/pencil-line'
import { ScanIcon } from '@vitnode/core/icons/scan'
import { SlidersHorizontalIcon } from '@vitnode/core/icons/sliders-horizontal'
import { TranslateIcon } from '@vitnode/core/icons/translate'

import actionsSmall from '@/site/home/assets/ai-window-actions-800.webp'
import actionsLarge from '@/site/home/assets/ai-window-actions.webp'
import altSmall from '@/site/home/assets/ai-window-alt-800.webp'
import altLarge from '@/site/home/assets/ai-window-alt.webp'
import moreSmall from '@/site/home/assets/ai-window-more-800.webp'
import moreLarge from '@/site/home/assets/ai-window-more.webp'
import reviewSmall from '@/site/home/assets/ai-window-review-800.webp'
import reviewLarge from '@/site/home/assets/ai-window-review.webp'
import translateSmall from '@/site/home/assets/ai-window-translate-800.webp'
import translateLarge from '@/site/home/assets/ai-window-translate.webp'
import writeSmall from '@/site/home/assets/ai-window-write-800.webp'
import writeLarge from '@/site/home/assets/ai-window-write.webp'
import anthropicLogo from '@/site/home/assets/ai/anthropic.svg'
import geminiLogo from '@/site/home/assets/ai/gemini.svg'
import openaiLogo from '@/site/home/assets/ai/openai.svg'

export type AiFeatureKey =
  | 'actions'
  | 'alt'
  | 'more'
  | 'review'
  | 'translate'
  | 'write'

/** The part of a screen the feature is about, in percent of the frame. */
export interface AiSpot {
  h: number
  w: number
  x: number
  y: number
}

export interface AiFeature {
  Icon: PhosphorIcon
  key: AiFeatureKey
  window: { large: string; small: string; spot: AiSpot; url: string }
}

export const AI_FEATURES: readonly AiFeature[] = [
  {
    Icon: PencilLineIcon,
    key: 'write',
    window: {
      large: writeLarge,
      small: writeSmall,
      spot: { h: 58.44, w: 28.75, x: 42.69, y: 40.81 },
      url: 'yourcommunity.com/forum/create/topic',
    },
  },
  {
    Icon: TranslateIcon,
    key: 'translate',
    window: {
      large: translateLarge,
      small: translateSmall,
      spot: { h: 12, w: 79.38, x: 10.31, y: 43 },
      url: 'yourcommunity.com/pl/forum/topics/iced-filter-coffee',
    },
  },
  {
    Icon: ScanIcon,
    key: 'alt',
    window: {
      large: altLarge,
      small: altSmall,
      spot: { h: 50, w: 30, x: 69.06, y: 1.73 },
      url: 'yourcommunity.com/admin/core/system/files',
    },
  },
  {
    Icon: ClipboardTextIcon,
    key: 'review',
    window: {
      large: reviewLarge,
      small: reviewSmall,
      spot: { h: 96.54, w: 30, x: 69.06, y: 1.73 },
      url: 'yourcommunity.com/admin/blog/articles/19/edit',
    },
  },
  {
    Icon: SlidersHorizontalIcon,
    key: 'actions',
    window: {
      large: actionsLarge,
      small: actionsSmall,
      spot: { h: 22.84, w: 71.88, x: 23.75, y: 38.56 },
      url: 'yourcommunity.com/admin/core/ai/actions',
    },
  },
  {
    Icon: InfinityIcon,
    key: 'more',
    window: {
      large: moreLarge,
      small: moreSmall,
      spot: { h: 13.56, w: 71.88, x: 23.75, y: 53.46 },
      url: 'yourcommunity.com/admin/core/ai',
    },
  },
]

/** Real marks, drawn on a white tile so each keeps its own colours. */
export const AI_PROVIDERS = [
  { key: 'openai', logo: openaiLogo },
  { key: 'anthropic', logo: anthropicLogo },
  { key: 'gemini', logo: geminiLogo },
] as const
