import type { LucideIcon } from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { PluginSlug } from '@/site/plugins/slugs'

export type PluginTone = 'ps-amber' | 'ps-azure' | 'ps-jade' | 'ps-rose'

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

/** A title with its muted/accented words: `{mark}` in `title` is where `mark` goes. */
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
 * A live card in a pair card, in place of its collage, where the visitor
 * switches the language. `reply`: a forum reply read in another language, with Show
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

export interface Question {
  answer: string
  key: string
  question: string
}

export interface ComparisonRow {
  alternative: string
  criterion: string
  Icon: LucideIcon
  tone: PluginTone
  vitnode: string
}

export interface MigrationSpec extends MarkedTitle {
  alternativeLabel: string
  lead: string
  rows: readonly ComparisonRow[]
  vitnodeLabel: string
}

/** One flanking tile in the /plugins-style 7-tile hero dock (3 left + plugin + 3 right). */
export interface HeroDockTile {
  Icon: LucideIcon
  key: string
  tone: PluginTone
}

/** One spot on the stage: its pill, the pieces it brings forward and a line on them. */
export interface StageHighlight {
  caption: string
  Icon: LucideIcon
  key: string
  label: string
  /** Ids of the pieces to bring forward. */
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
    faq: readonly Question[]
    firstStep: string
    /** Tabby: knocking a draft off `perch` (a fragment), or giving reactions. */
    pet: { kind: 'knock'; perch: FragmentCut } | { kind: 'reactor' }
    text: string
  }
  /** The splat under /docs. */
  guide: string
  hero: {
    /** Six flanking tiles around the plugin's center tile in the /plugins-style dock. */
    dock: readonly [
      HeroDockTile,
      HeroDockTile,
      HeroDockTile,
      HeroDockTile,
      HeroDockTile,
      HeroDockTile,
    ]
    installLabel: string
    lead: string
    /** The headline's two lines, styled like /plugins (`Line 1.` + muted `Line 2.`). */
    lines: readonly [string, string]
    /** The label of the button to the plugin running on this site. */
    live: string
  }
  included: MarkedTitle & {
    eyebrow: string
    items: readonly Feature[]
    text: string
  }
  migration: MigrationSpec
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
}
