import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'

import type { PluginEntry } from './catalog'

import { AddSection } from './page/add-section'
import { PLUGIN_PAGE_CONTENT } from './page/content'
import { IncludedSection } from './page/included'
import { PairSection } from './page/pair'
import { ScreenStrip } from './page/screen-strip'
import { SplitSection } from './page/split-block'
import { StageHero } from './page/stage-hero'

/**
 * What the shared final call to action and Tabby read. The page's own copy
 * is English only and lives in `page/content`.
 */
export const PLUGIN_PAGE_NAMESPACES = [
  'core.global',
  'site.home.hero',
  'site.home.cta',
  'site.home.pet',
] as const

/**
 * One plugin's own page, the same template for every plugin: the stage
 * header, two split blocks with the collage on alternate sides, a pair of
 * cards, what comes without extra work, every screen in a strip, the command
 * to add it, and the shared final call to action. Load
 * `page/plugin-page.css` in the route's `head`.
 */
export const PluginPage = ({ plugin }: { plugin: PluginEntry }) => {
  const content = PLUGIN_PAGE_CONTENT[plugin.slug]
  const [first, second] = content.splits

  return (
    <RouteMessages namespaces={PLUGIN_PAGE_NAMESPACES}>
      <MarketingPage>
        <StageHero content={content} plugin={plugin} />
        <SplitSection block={first} />
        <SplitSection block={second} isFlipped />
        <PairSection pair={content.pair} />
        <IncludedSection included={content.included} />
        <ScreenStrip
          eyebrow={content.strip.eyebrow}
          name={plugin.name.toLowerCase()}
          shots={content.strip.shots}
        />
        <AddSection content={content} plugin={plugin} />
        <FinalCtaSection />
      </MarketingPage>
    </RouteMessages>
  )
}
