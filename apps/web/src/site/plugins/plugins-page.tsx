// The /plugins hub: the official plugins as large cards with a preview each,
// what plugins have to do with AI, what a plugin is and what is inside one,
// what happens after the command, and how to build your own. The sections
// live in `./hub`; the copy is English-only and sits in `./hub/content`.
import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'

import { HubAfter } from './hub/after'
import { HubAi } from './hub/ai'
import { HubAnatomy } from './hub/anatomy'
import { HubBuild } from './hub/build'
import { HubHero } from './hub/hero'
import { HubProvider } from './hub/hub-context'
import { HubShelf } from './hub/shelf'
import { HubWhat } from './hub/what'

/** The translations the page reads; its own copy is English-only, so only the final call to action and its pet use them. */
export const PLUGINS_PAGE_NAMESPACES = [
  'core.global',
  'site.home.hero',
  'site.home.cta',
  'site.home.pet',
] as const

export const PluginsPage = () => (
  <RouteMessages namespaces={PLUGINS_PAGE_NAMESPACES}>
    <HubProvider>
      <MarketingPage>
        <HubHero />
        <HubShelf />
        <HubAi />
        <HubWhat />
        <HubAnatomy />
        <HubAfter />
        <HubBuild />
        <FinalCtaSection />
      </MarketingPage>
    </HubProvider>
  </RouteMessages>
)
