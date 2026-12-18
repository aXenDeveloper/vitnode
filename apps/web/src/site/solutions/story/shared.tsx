import { Link } from '@tanstack/react-router'
import { ArrowDownIcon } from '@vitnode/core/icons/arrow-down'
import { ArrowUpRightIcon } from '@vitnode/core/icons/arrow-up-right'
import { CaretDownIcon } from '@vitnode/core/icons/caret-down'
import { PlusIcon } from '@vitnode/core/icons/plus'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { AgentCopy } from '@/site/home/sections/actions'

import type { SolutionSlug } from '../catalog'

import { Player } from '../stories/player'
import { tours } from '../stories/tours'
import { AiDemo } from './ai'
import { DeploymentDemo } from './deployment'
import { HelpDemo } from './help'
import { MembersDemo } from './members'
import { MembershipsDemo } from './memberships'
import { ModerationDemo } from './moderation'
import { SecurityDemo } from './security'
import { pages } from './topics'

const demos = {
  ai: AiDemo,
  security: SecurityDemo,
  moderation: ModerationDemo,
  deployment: DeploymentDemo,
  members: MembersDemo,
  'help-center': HelpDemo,
  'membership-site': MembershipsDemo,
}
export const Demo = ({ id }: { id: SolutionSlug }) => {
  if (
    id === 'gaming-guild' ||
    id === 'multilingual-magazine' ||
    id === 'open-source-hub'
  ) {
    const tour = tours.find((item) => item.slug === id)
    return (
      tour && (
        <div className="sp-demo">
          <Player tour={tour} />
        </div>
      )
    )
  }
  const Example = demos[id]
  return (
    <div className="sp-demo">
      <Example />
    </div>
  )
}
export const Jump = ({ id }: { id: SolutionSlug }) => {
  const t = useTranslations(`site.solutions.pages.${id}`)
  return (
    <a className="sp-button" href="#try">
      <ArrowDownIcon aria-hidden size={18} />
      {t('action')}
    </a>
  )
}
export const Brief = ({ id }: { id: SolutionSlug }) => {
  const t = useTranslations('site.solutions.story')
  const page = pages[id]
  const instructions = `Read AGENTS.md if present. Start at https://vitnode.com/llms.txt and https://vitnode.com${page.guide}. Show your plan and flag any custom work before editing.`
  return (
    <section className="sp-container sp-brief">
      <h2 className="sp-h2">{t('brief_title')}</h2>
      <div className="sp-stack">
        <p lang="en">{page.brief}</p>
        <details className="mk-fold text-sm">
          <summary className="flex cursor-pointer items-center gap-2 py-3 font-medium [&::-webkit-details-marker]:hidden">
            <CaretDownIcon
              aria-hidden
              className="size-4 shrink-0 in-open:rotate-180 motion-safe:transition-transform"
            />
            {t('brief_instructions')}
          </summary>
          <div lang="en">{instructions}</div>
        </details>
        <AgentCopy prompt={`${page.brief}\n\n${instructions}`} />
      </div>
    </section>
  )
}

const QUESTIONS = [0, 1, 2] as const

export const Questions = ({ id }: { id: SolutionSlug }) => {
  const t = useTranslations(`site.solutions.pages.${id}.questions`)
  const tStory = useTranslations('site.solutions.story')
  const tNames = useTranslations('site.solutions.names')
  const { next } = pages[id]
  return (
    <section className="sp-row sp-container">
      <div className="sp-stack">
        <h2 className="sp-h2">{tStory('questions_title')}</h2>
        <HomePet className="h-20 w-18" state="hello" />
        <Link className="sp-link" params={{ slug: next }} to="/solutions/$slug">
          {tStory('explore', { name: tNames(next) })}
          <ArrowUpRightIcon aria-hidden size={18} />
        </Link>
      </div>
      <div>
        {QUESTIONS.map((q) => (
          <details className="mk-fold sp-fold" key={q}>
            <summary>
              {t(`${q}.question`)}
              <PlusIcon aria-hidden size={18} />
            </summary>
            <div>
              <p>{t(`${q}.answer`)}</p>
            </div>
          </details>
        ))}
      </div>
    </section>
  )
}
