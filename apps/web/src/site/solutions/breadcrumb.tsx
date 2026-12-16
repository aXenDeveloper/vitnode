import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { useTranslations } from 'use-intl'

import { isSolutionSlug } from './catalog'

const SolutionsCrumb = () => (
  <span>{useTranslations('site.menu')('solutions')}</span>
)

const SolutionCrumb = ({ slug }: { slug: string }) => (
  <span>{useTranslations('site.solutions.names')(slug)}</span>
)

export const SOLUTIONS_CRUMB_NAMESPACES = ['site.menu'] as const
export const SOLUTION_CRUMB_NAMESPACES = ['site.solutions.names'] as const

export const SolutionsBreadcrumb = () => (
  <RouteMessages namespaces={SOLUTIONS_CRUMB_NAMESPACES}>
    <SolutionsCrumb />
  </RouteMessages>
)

export const SolutionBreadcrumb = ({
  params,
}: {
  params: Readonly<Record<string, string>>
}) =>
  params.slug && isSolutionSlug(params.slug) ? (
    <RouteMessages namespaces={SOLUTION_CRUMB_NAMESPACES}>
      <SolutionCrumb slug={params.slug} />
    </RouteMessages>
  ) : (
    <SolutionsBreadcrumb />
  )
