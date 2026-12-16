/** Every solution page, in the order the overview lists them. */
export const SOLUTION_SLUGS = [
  'ai',
  'security',
  'moderation',
  'deployment',
  'members',
  'gaming-guild',
  'help-center',
  'membership-site',
  'multilingual-magazine',
  'open-source-hub',
] as const

/** Its name is the message `site.solutions.names.<slug>`. */
export type SolutionSlug = (typeof SOLUTION_SLUGS)[number]

export const isSolutionSlug = (slug: string): slug is SolutionSlug =>
  SOLUTION_SLUGS.some((known) => known === slug)

export const solutionPath = (slug: string) => `/solutions/${slug}`
