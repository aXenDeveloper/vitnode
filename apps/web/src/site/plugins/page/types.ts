import type { LucideIcon } from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { Screen } from '@/site/marketing/screens'
import type { PackageManager } from '@/site/marketing/use-package-manager'
import type { PluginSlug } from '@/site/plugins/slugs'

/**
 * Where a fragment stands in a collage, in percent of the collage's width:
 * `y` too, so a place keeps its meaning whatever the collage's height.
 */
export interface Place {
  w: number
  x: number
  y: number
}

export interface Piece {
  cut: FragmentCut
  /** How far the piece follows the pointer on the stage, in pixels. */
  depth?: number
  /** A name unique within its collage. */
  id: string
  /** Its place from 64rem up; leave out to hide it there. */
  lg?: Place
  /** Something live drawn over the fragment, such as co-authors' cursors. */
  overlay?: 'coauthors'
  /** Its place below 64rem; leave out to hide it there. */
  sm?: Place
  /** Stacking order within the collage, back to front. */
  z: number
}

export interface CollageSpec {
  /** The collage's height in percent of its width, from 64rem up and below. */
  height: { lg: number; sm: number }
  pieces: readonly Piece[]
}

export interface Feature {
  Icon: LucideIcon
  key: string
  text: string
  title: string
}

/** A title with its marked words: `{mark}` in `title` is where `mark` goes. */
export interface MarkedTitle {
  mark: string
  title: string
}

/** Words and a collage side by side, with three features under the words. */
export interface SplitBlock extends MarkedTitle {
  collage: CollageSpec
  eyebrow: string
  features: readonly [Feature, Feature, Feature]
  id: string
  paragraphs: readonly [string, string]
}

/** One language of a {@link LanguageDemo}. */
export interface LanguageVariant {
  /** The BCP 47 code, for `lang` and `hreflang`. */
  code: string
  /** Article demo: the first line, shown on wide screens where the card has room. */
  excerpt?: string
  /** The switch's label, in the language itself. */
  label: string
  /** Article demo: the address of this translation, without the host. */
  path?: string
  /** The words in this language: the reply, or the article's title. */
  text: string
}

/**
 * A live card above a pair card's collage where the visitor switches the
 * language. `reply`: a forum reply read in another language, with Show
 * original. `article`: an article whose title and address change per language.
 */
export interface LanguageDemo {
  /** Reply: who wrote it. Article: the category over the title. */
  byline: string
  kind: 'article' | 'reply'
  /** The line under the card. */
  note: string
  /** What the switch is called for assistive technology. */
  switchLabel: string
  /** The first one is the language it was written in. */
  variants: readonly [LanguageVariant, LanguageVariant, LanguageVariant]
}

/**
 * What a pair card shows between its words and its features: real fragments
 * in a collage, or a live language card.
 */
export type PairVisual =
  | { collage: CollageSpec; demo?: never }
  | { collage?: never; demo: LanguageDemo }

/** One card of the pair: its rows line up with the other card's. */
export type PairCard = MarkedTitle &
  PairVisual & {
    eyebrow: string
    features: readonly [Feature, Feature, Feature]
    id: string
    lead: string
    /** `night` is the dark theme with a primary glow at the top. */
    tone: 'dark' | 'light' | 'night'
  }

export interface IncludedItem {
  Icon: LucideIcon
  key: string
  text: string
  title: string
}

/** One whole screen of the plugin in the strip. */
export interface StripShot {
  Icon: LucideIcon
  key: string
  label: string
  line: string
  screen: Screen
  title: string
}

export type { PackageManager }

/** A question a visitor has before installing, answered in a few lines. */
export interface Question {
  answer: string
  key: string
  question: string
}

/** One row of the "VitNode plugin vs alternatives" table. */
export interface ComparisonRow {
  alternative: string
  criterion: string
  vitnode: string
}

export interface ComparisonSpec extends MarkedTitle {
  alternativeLabel: string
  eyebrow: string
  lead: string
  rows: readonly ComparisonRow[]
  vitnodeLabel: string
}

/** One spot on the stage: its pill, the pieces it brings forward and a line on them. */
export interface StageHighlight {
  caption: string
  Icon: LucideIcon
  key: string
  label: string
  /** Ids of the stage's pieces; a pill whose pieces are all hidden at a width is hidden too. */
  pieces: readonly string[]
}

export interface StageSpec extends CollageSpec {
  /** The pills over the stage, after an Overview pill that brings nothing forward. */
  highlights: readonly StageHighlight[]
  /** The line under the pills while Overview is picked. */
  overview: string
}

export interface PluginPageContent {
  add: MarkedTitle & {
    caption: string
    /** Compact 2-file config preview shown under the CLI command so nothing feels hidden. */
    configSnippet: string
    /** What a visitor asks before installing, under the block. */
    faq: readonly Question[]
    /** The package with its tag, as `bun add` takes it. */
    package: string
    /** Tabby: knocking a draft off `perch` (a fragment), or giving reactions. */
    pet: { kind: 'knock'; perch: FragmentCut } | { kind: 'reactor' }
    text: string
  }
  comparison: ComparisonSpec
  /** The splat under /docs. */
  guide: string
  hero: {
    lead: string
    /** The headline's two lines; `{mark}` in the second is where `mark` goes. */
    lines: readonly [string, string]
    /** The label of the button to the plugin running on this site. */
    live: string
    mark: string
  }
  included: MarkedTitle & {
    items: readonly IncludedItem[]
    text: string
  }
  /** The way to the other plugin, under "Add it". */
  other: { line: string; link: string; slug: PluginSlug }
  pair: MarkedTitle & {
    cards: readonly [PairCard, PairCard]
    eyebrow: string
    text: string
  }
  source: string
  splits: readonly [SplitBlock, SplitBlock]
  stage: StageSpec
  strip: { eyebrow: string; shots: readonly StripShot[] }
}
