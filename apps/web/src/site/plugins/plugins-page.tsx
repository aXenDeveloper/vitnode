import { ArrowDown, Blocks, Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { PluginPoster } from '@/site/home/sections/plugin-shelf'
import { MarketingPage } from '@/site/marketing/marketing-page'

import { PLUGINS } from './catalog'
import { PluginHero } from './hero'
import { HubBenefits } from './hub/benefits'
import { HubBuilder } from './hub/builder'
import { Integrations } from './hub/catalog'
import { HubInstall } from './hub/install'
import { HubWhat } from './hub/what'

/** What the page reads: its route warms them and wraps the page in them. */
export const PLUGINS_PAGE_NAMESPACES = [
  'core.global',
  'site.home.hero',
  'site.home.shelf',
  'site.home.cta',
  'site.home.pet',
  'site.plugins.hub',
  'site.scenes',
  'site.screens',
] as const

export const PluginsPage = () => {
  const t = useTranslations('site.plugins.hub.hero')
  const [plugin, select] = useState(PLUGINS[0])
  return (
    <div className="sp-stage" data-page="plugins">
      <MarketingPage className="ps-store sp-page">
        <div className="sp-opening">
          <PluginHero
            lead={t('lead')}
            lines={[t('line1'), t('line2')]}
            slug="plugins"
          >
            <a className="sp-button" href="#plugins">
              <ArrowDown aria-hidden size={18} />
              {t('browse')}
            </a>
            <a className="sp-link" href="#build">
              <Blocks aria-hidden size={18} />
              {t('build')}
            </a>
          </PluginHero>
          <section
            aria-label={t('official')}
            className="sp-story-demo sp-container grid gap-5 sm:grid-cols-2"
            id="plugins"
          >
            {PLUGINS.map((item) => (
              <div
                className="ps-poster-card bg-card text-card-foreground flex min-w-0 flex-col gap-3 overflow-clip rounded-2xl"
                id={item.slug}
                key={item.slug}
              >
                <PluginPoster slug={item.slug} />
                <a
                  className="ps-link mt-auto mb-4 ml-5 sm:ml-6"
                  href="#add"
                  onClick={() => select(item)}
                >
                  <Download aria-hidden />
                  {t('install', { name: item.name })}
                </a>
              </div>
            ))}
          </section>
        </div>
        <HubWhat />
        <Integrations />
        <HubBuilder />
        <HubInstall plugin={plugin} select={select} />
        <HubBenefits />
        <FinalCtaSection />
      </MarketingPage>
    </div>
  )
}
