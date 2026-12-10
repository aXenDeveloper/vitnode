import type { LucideIcon } from 'lucide-react'

import type { FragmentCut } from '@/site/marketing/fragment'
import type { Screen } from '@/site/marketing/screens'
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

/** One card of the pair: its rows line up with the other card's. */
export interface PairCard extends MarkedTitle {
  collage: CollageSpec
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

export type PackageManager = 'bun' | 'npm' | 'pnpm'

export interface PluginPageContent {
  add: MarkedTitle & {
    caption: string
    commands: Record<PackageManager, string>
    /** The honest line for someone who runs one somewhere else today. */
    move: string
    /** A warning under the command, while the package is not published. */
    note?: string
    /** Tabby: knocking a draft off `perch` (a fragment), or giving reactions. */
    pet: { kind: 'knock'; perch: FragmentCut } | { kind: 'reactor' }
    text: string
  }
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
  stage: CollageSpec
  strip: { eyebrow: string; shots: readonly StripShot[] }
}
