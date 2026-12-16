import { cn } from 'cn'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'
import { Chapters } from '@/site/solutions/story/story-chapters'

import type { PluginEntry } from './catalog'
import type { PluginSlug } from './slugs'

import { AddSection } from './page/add-section'
import { BlogEditorAiDemo } from './page/blog-ai-demo'
import { pluginChapters } from './page/chapters'
import { usePluginPageContent } from './page/content'
import { ForumDuplicateDemo } from './page/duplicate-demo'
import { IncludedSection } from './page/included'
import { PairSection } from './page/pair'
import { StageHero } from './page/stage-hero'

/** What a plugin's page reads: its route warms them and wraps the page in them. */
export const pluginPageNamespaces = (slug: PluginSlug): readonly string[] => [
  'core.global',
  'site.home.cta',
  'site.home.hero',
  'site.home.pet',
  'site.plugins.hub.builder',
  'site.plugins.page',
  'site.scenes',
  'site.screens',
  'site.solutions.story',
  `site.plugins.${slug}`,
]

export const PluginPage = ({ plugin }: { plugin: PluginEntry }) => {
  const content = usePluginPageContent(plugin.slug)

  return (
    <div className="sp-stage" data-page={plugin.slug}>
      <MarketingPage className={cn('sp-page ps-store', `ps-${plugin.slug}`)}>
        <StageHero content={content} plugin={plugin} />
        <Chapters
          items={pluginChapters[plugin.slug]}
          namespace={`site.plugins.${plugin.slug}.chapters`}
        />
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
    </div>
  )
}
