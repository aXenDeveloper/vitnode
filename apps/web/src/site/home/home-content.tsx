import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { HOME_NAMESPACES } from '@/site/home/namespaces'
import { Business } from '@/site/home/sections/business'
import { CoreTour } from '@/site/home/sections/core-tour'
import { FAQ } from '@/site/home/sections/faq'
import { Features } from '@/site/home/sections/features'
import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { Hero } from '@/site/home/sections/hero'
import { PluginShelf } from '@/site/home/sections/plugin-shelf'
import { Studio } from '@/site/home/sections/studio'
import { MarketingPage } from '@/site/marketing/marketing-page'

export const HomeRouteContent = () => (
  <RouteMessages namespaces={HOME_NAMESPACES}>
    <MarketingPage className="vn-page vn-plus">
      <Hero />
      <Studio />
      <CoreTour />
      <Features />
      <Business />
      <PluginShelf />
      <FAQ />
      <FinalCtaSection />
    </MarketingPage>
  </RouteMessages>
)
