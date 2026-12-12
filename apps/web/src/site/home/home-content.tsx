import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { ArrowDown, CodeXml, Scale } from 'lucide-react'
import { useTranslations } from 'use-intl'

import { HOME_NAMESPACES } from '@/site/home/namespaces'
import { Actions, Byline } from '@/site/home/sections/actions'
import { Business } from '@/site/home/sections/business'
import { Company, PluginShelf } from '@/site/home/sections/company'
import { CoreTour } from '@/site/home/sections/core-tour'
import {
  type EstimateModel,
  Rolling,
  slot,
  useEstimate,
} from '@/site/home/sections/estimate'
import { Index } from '@/site/home/sections/faq'
import { Features } from '@/site/home/sections/features'
import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { Hero } from '@/site/home/sections/hero'
import { PluginTiles } from '@/site/home/sections/ideas'
import { Studio } from '@/site/home/sections/studio'
import { LICENSE_URL, REPOSITORY_URL } from '@/site/marketing/links'
import { MarketingPage } from '@/site/marketing/marketing-page'
import { GitHubIcon } from '@/site/marketing/shared'

const Opening = ({ percent }: Pick<EstimateModel, 'percent'>) => {
  const t = useTranslations('site.home.hero')

  return (
    <>
      <PluginTiles />
      <h1>
        {t('title_line1')}
        <br />
        <span>{t('title_line2')}</span>
      </h1>
      <p>{t('description')}</p>
      <Actions />
      <div className="ce-trust text-sm font-medium">
        <a href={LICENSE_URL} rel="noopener noreferrer" target="_blank">
          <Scale aria-hidden />
          MIT
        </a>
        <a href={REPOSITORY_URL} rel="noopener noreferrer" target="_blank">
          <GitHubIcon />
          {t('steal_code')}
        </a>
        <a href="#plugins">
          <CodeXml aria-hidden />
          <span>
            <Rolling
              text={t('fewer_tokens', { percent: slot(0) })}
              values={[percent]}
            />
          </span>
          <ArrowDown aria-hidden />
        </a>
      </div>
      <Byline />
    </>
  )
}

const HomeSections = () => {
  const t = useTranslations('site.home')
  const estimate = useEstimate()

  return (
    <MarketingPage className="vn-page vn-air vn-plus ce-page">
      <Hero>
        <Opening percent={estimate.percent} />
      </Hero>
      <CoreTour />
      <section
        aria-labelledby="studio-title"
        className="ce-section vn-plugins"
        id="plugins"
      >
        <Studio model={estimate} />
      </section>
      <Features />
      <Company />
      <Business />
      <PluginShelf />
      <section
        aria-label={t('faq.kicker')}
        className="vn-section vn-faq"
        id="faq"
      >
        <Index />
      </section>
      <FinalCtaSection />
    </MarketingPage>
  )
}

export const HomeRouteContent = () => (
  <RouteMessages namespaces={HOME_NAMESPACES}>
    <HomeSections />
  </RouteMessages>
)
