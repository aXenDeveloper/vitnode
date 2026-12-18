import { BooksIcon } from '@vitnode/core/icons/books'
import { BriefcaseIcon } from '@vitnode/core/icons/briefcase'
import { BrowserIcon } from '@vitnode/core/icons/browser'
import { CaretDownIcon } from '@vitnode/core/icons/caret-down'
import { DatabaseIcon } from '@vitnode/core/icons/database'
import { GraduationCapIcon } from '@vitnode/core/icons/graduation-cap'
import { StackIcon } from '@vitnode/core/icons/stack'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { More } from '@/site/home/sections/actions'
import { Brief } from '@/site/home/sections/demo'
import { tokenEstimate } from '@/site/home/token-estimate'

// The prompt is in English in every locale, just like the agent setup instructions.
const examples = [
  {
    id: 'jobs',
    Icon: BriefcaseIcon,
    request: 'Build a job board plugin.',
    definition:
      'Define a Job with a title, location, salary and application URL.',
    page: 'a vacancy page with an application link',
    action: 'publish a job opening',
  },
  {
    id: 'courses',
    Icon: GraduationCapIcon,
    request: 'Build a courses plugin.',
    definition:
      'Define a Course with a title, instructor, duration and lesson outline.',
    page: 'a course page with a lesson outline',
    action: 'restore a lesson outline',
  },
  {
    id: 'books',
    Icon: BooksIcon,
    request: 'Build a book club plugin.',
    definition: 'Define a Book with a title, author, genre and synopsis.',
    page: 'a reading list with individual book pages',
    action: 'draft a book synopsis',
  },
] as const

const outputs = [
  ['storage', DatabaseIcon],
  ['engine', StackIcon],
  ['admin', BrowserIcon],
] as const

const Wires = ({ active }: { active?: number }) => (
  <svg
    aria-hidden
    className="vn-flow-wires"
    fill="none"
    preserveAspectRatio="none"
    viewBox="0 0 120 300"
  >
    {[50, 150, 250].map((y, i) => {
      const d =
        active === undefined
          ? `M0 150 C65 150 55 ${y} 120 ${y}`
          : `M0 ${y} C65 ${y} 55 150 120 150`
      return (
        <g key={y}>
          <path d={d} stroke="var(--border)" strokeWidth={2} />
          {(active === undefined || active === i) && (
            <>
              <path
                className="vn-flow-trace"
                d={d}
                pathLength={1}
                strokeWidth={2.5}
              />
              <path className="vn-flow-pulse" d={d} pathLength={1} />
            </>
          )}
        </g>
      )
    })}
  </svg>
)

export const Studio = () => {
  const t = useTranslations('site.home.studio')
  const [picked, setPicked] = useState(0)
  const { id, request, definition, page, action } = examples[picked]
  const task = `${definition} Add a slug and use generated storage, validation and AdminCP forms. Add a staff navigation link. Enable publication for drafts and editorial for revision history and restore. Design ${page}. Explicitly list only the fields needed by that page in publicApi.fields. Verify that guests can only read published entries, private fields stay private and only authorized editors can change or restore records. Demonstrate how to ${action} in the AdminCP.`
  return (
    <section aria-labelledby="studio-title" className="vn-plugins" id="plugins">
      <div className="vn-wrap">
        <header className="vn-flow-heading">
          <h2 id="studio-title">{t('title')}</h2>
          <div>
            <p>{t('description')}</p>
            <More href="/docs/content-engine">{t('explore')}</More>
          </div>
        </header>
        <div className="vn-flow" data-plugin={id}>
          <div
            aria-label={t('types_label')}
            className="vn-flow-list vn-flow-input"
            role="group"
          >
            {examples.map(({ Icon, id: option }, index) => (
              <button
                aria-pressed={index === picked}
                key={option}
                onClick={() => setPicked(index)}
                type="button"
              >
                <Icon aria-hidden />
                <span>
                  {t(`types.${option}.label`)}
                  <small>{t(`types.${option}.fields`)}</small>
                </span>
              </button>
            ))}
          </div>
          <Wires active={picked} key={'in-' + id} />
          <div className="vn-flow-chip">
            <img
              alt="VitNode"
              height="72"
              key={id}
              src="/logo_vitnode_icon.svg"
              width="72"
            />
          </div>
          <Wires key={'out-' + id} />
          <ul
            aria-atomic="true"
            aria-live="polite"
            className="vn-flow-list vn-flow-output"
          >
            {outputs.map(([feature, Icon]) => (
              <li key={feature}>
                <Icon aria-hidden />
                <span>
                  {t(`outputs.${feature}`)}
                  <small key={id}>{t(`types.${id}.${feature}`)}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="vn-flow-prompt">
          <Brief request={request} task={task} />
          <details className="mk-fold text-muted-foreground max-w-2xl text-sm leading-relaxed">
            <summary className="flex min-h-11 cursor-pointer items-center justify-center gap-2 text-center font-medium underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
              {t('estimate', { percent: tokenEstimate.percent })}
              <CaretDownIcon
                aria-hidden
                className="size-4 shrink-0 motion-safe:transition-transform in-open:rotate-180"
              />
            </summary>
            <div>
              <p className="text-center text-pretty">
                {t('assumptions', tokenEstimate)}
              </p>
            </div>
          </details>
        </div>
      </div>
    </section>
  )
}
