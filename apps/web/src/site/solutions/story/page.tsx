import type { ReactNode } from 'react'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'

import type { SolutionSlug } from '../catalog'

export const StoryPage = ({
  id,
  children,
}: {
  children: ReactNode
  id: 'overview' | SolutionSlug
}) => (
  <div className="sp-stage" data-page={id}>
    <MarketingPage className="sp-page">
      {children}
      <FinalCtaSection />
    </MarketingPage>
  </div>
)
