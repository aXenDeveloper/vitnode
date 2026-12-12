import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { useState } from 'react'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'

import { HubBenefits } from './hub/benefits'
import { HubBuilder } from './hub/builder'
import { HubCatalog } from './hub/catalog'
import { SHELF_PLUGINS } from './hub/content'
import { HubHero } from './hub/hero'
import { HubInstall } from './hub/install'
import { HubWhat } from './hub/what'

/** The translations the page reads; its own copy is English-only, so only the final call to action and its pet use them. */
export const PLUGINS_PAGE_NAMESPACES = [
  'core.global',
  'site.home.hero',
  'site.home.cta',
  'site.home.pet',
] as const

export const PluginsPage = () => {
  const [plugin, select] = useState(SHELF_PLUGINS[0])

  return (
    <RouteMessages namespaces={PLUGINS_PAGE_NAMESPACES}>
      <MarketingPage className="ps-store">
        <HubHero />
        <HubCatalog install={select} />
        <HubWhat />
        <HubInstall plugin={plugin} select={select} />
        <HubBuilder />
        <HubBenefits />
        <FinalCtaSection />
      </MarketingPage>
    </RouteMessages>
  )
}
