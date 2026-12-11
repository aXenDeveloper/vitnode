import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { HOME_NAMESPACES } from '@/site/home/namespaces'
import { AiSection } from '@/site/home/sections/ai'
import { BentoSection } from '@/site/home/sections/bento'
import { CompaniesSection } from '@/site/home/sections/companies'
import { ContentEngineSection } from '@/site/home/sections/content-engine'
import { FaqSection } from '@/site/home/sections/faq'
import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { GallerySection } from '@/site/home/sections/gallery'
import { HeroSection } from '@/site/home/sections/hero'
import { PluginsSection } from '@/site/home/sections/plugins'
import { MarketingPage } from '@/site/marketing/marketing-page'

export const HomeRouteContent = () => (
  <RouteMessages namespaces={HOME_NAMESPACES}>
    <MarketingPage>
      <HeroSection />
      <ContentEngineSection />
      <GallerySection />
      <BentoSection />
      <PluginsSection />
      <AiSection />
      <CompaniesSection />
      <FaqSection />
      <FinalCtaSection />
    </MarketingPage>
  </RouteMessages>
)
