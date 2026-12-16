import type { SolutionSlug } from './catalog'

const SHARED_NAMESPACES = [
  'core.global',
  'site.home.cta',
  'site.home.hero',
  'site.home.pet',
  'site.scenes',
  'site.solutions.names',
  'site.solutions.player',
  'site.solutions.tours',
] as const

/** What the solutions overview reads; its route's loader warms the same set. */
export const SOLUTIONS_NAMESPACES = [
  ...SHARED_NAMESPACES,
  'site.solutions.overview',
] as const

/** What one solution page reads: the shared words, its own and its demo's. */
export const solutionNamespaces = (slug: SolutionSlug): readonly string[] => [
  ...SHARED_NAMESPACES,
  'site.home.agent',
  'site.screens',
  'site.solutions.demos',
  'site.solutions.story',
  `site.solutions.pages.${slug}`,
]
