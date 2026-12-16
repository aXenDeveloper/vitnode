import { useTranslations } from 'use-intl'

import { StoryHero } from '@/site/marketing/backdrop'

import type { SolutionSlug } from '../catalog'

import { chapters } from './chapters'
import { FindGuide } from './help'
import { Landscape } from './landscape'
import { Docs } from './media'
import { StoryPage } from './page'
import { Brief, Demo, Jump, Questions } from './shared'
import { Chapters } from './story-chapters'
import { pages } from './topics'

/** One solution page. Its route wraps it in the messages of `solutionNamespaces`. */
export const Story = ({ id }: { id: SolutionSlug }) => {
  const t = useTranslations(`site.solutions.pages.${id}`)
  return (
    <StoryPage id={id}>
      <div className="sp-opening">
        <StoryHero
          lead={t('lead')}
          scene={<Landscape id={id} />}
          title={[t('title1'), t('title2')]}
        >
          <Jump id={id} />
          <Docs to={pages[id].guide} />
        </StoryHero>
        <section
          aria-label={t('lab')}
          className="sp-story-demo sp-container"
          id="try"
        >
          <Demo id={id} />
        </section>
      </div>
      <Chapters
        items={chapters[id]}
        namespace={`site.solutions.pages.${id}.chapters`}
      />
      {id === 'help-center' && <FindGuide />}
      {id !== 'ai' && <Brief id={id} />}
      <Questions id={id} />
    </StoryPage>
  )
}
