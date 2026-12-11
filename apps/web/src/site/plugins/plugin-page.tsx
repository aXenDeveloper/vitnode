import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'

import type { PluginEntry } from './catalog'

import { AddSection } from './page/add-section'
import { ComparisonSection } from './page/comparison-section'
import { PLUGIN_PAGE_CONTENT } from './page/content'
import { ForumDuplicateDemo } from './page/duplicate-demo'
import { IncludedSection } from './page/included'
import { PairSection } from './page/pair'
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
 * cards, what comes without extra work, a live interactive demo (where
 * applicable), a concrete comparison table, the command or AI agent prompt to
 * add it with three questions before installing, and the shared final call to
 * action. Load `page/plugin-page.css` in the route's `head`.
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
        {plugin.slug === 'forum' ? <ForumDuplicateDemo /> : null}
        <IncludedSection included={content.included} />
        <ComparisonSection comparison={content.comparison} />
        <AddSection content={content} plugin={plugin} />
        <FinalCtaSection />
      </MarketingPage>
    </RouteMessages>
  )
}
