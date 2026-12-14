import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { cn } from 'cn'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'

import type { PluginEntry } from './catalog'

import { AddSection } from './page/add-section'
import { BlogEditorAiDemo } from './page/blog-ai-demo'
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

export const PluginPage = ({ plugin }: { plugin: PluginEntry }) => {
  const content = PLUGIN_PAGE_CONTENT[plugin.slug]
  const [first, second] = content.splits

  return (
    <RouteMessages namespaces={PLUGIN_PAGE_NAMESPACES}>
      <MarketingPage className={cn('ps-store', `ps-${plugin.slug}`)}>
        <StageHero content={content} plugin={plugin} />
        <SplitSection block={first} />
        <SplitSection block={second} isFlipped />
        {plugin.slug === 'forum' ? (
          <ForumDuplicateDemo />
        ) : (
          <BlogEditorAiDemo />
        )}
        <PairSection pair={content.pair} />
        <IncludedSection included={content.included} />
        <AddSection content={content} plugin={plugin} />
        <FinalCtaSection />
      </MarketingPage>
    </RouteMessages>
  )
}
