import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { HOME_NAMESPACES } from '@/site/home/namespaces'
import { AiSection } from '@/site/home/sections/ai'
import { BentoSection } from '@/site/home/sections/bento'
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
      <GallerySection />
      <BentoSection />
      <PluginsSection />
      <AiSection />
      <FaqSection />
      <FinalCtaSection />
    </MarketingPage>
  </RouteMessages>
)
