import { ArrowDownIcon } from '@vitnode/core/icons/arrow-down'
import { DownloadIcon } from '@vitnode/core/icons/download'
import { ShapesIcon } from '@vitnode/core/icons/shapes'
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
              <ArrowDownIcon aria-hidden size={18} />
              {t('browse')}
            </a>
            <a className="sp-link" href="#build">
              <ShapesIcon aria-hidden size={18} />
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
                  <DownloadIcon aria-hidden />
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
