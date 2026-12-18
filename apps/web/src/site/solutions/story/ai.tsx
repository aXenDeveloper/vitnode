import { Pet } from '@vitnode/core/components/pet/pet'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import { AddressBookIcon } from '@vitnode/core/icons/address-book'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { BriefcaseIcon } from '@vitnode/core/icons/briefcase'
import { CheckIcon } from '@vitnode/core/icons/check'
import { GraduationCapIcon } from '@vitnode/core/icons/graduation-cap'
import { PencilLineIcon } from '@vitnode/core/icons/pencil-line'
import { useId, useState } from 'react'
import { useTranslations } from 'use-intl'

import './ai.css'

// The prompts are in English in every locale, just like the agent setup instructions.
const projects = [
  {
    id: 'jobs',
    Icon: BriefcaseIcon,
    request:
      'Build a job board plugin. Let guests filter published jobs by city. Keep drafts private.',
  },
  {
    id: 'courses',
    Icon: GraduationCapIcon,
    request:
      'Build a courses plugin. Group published courses by instructor. Keep drafts private.',
  },
  {
    id: 'crm',
    Icon: AddressBookIcon,
    request:
      'Build a private CRM plugin. List follow-ups by date. Restrict all records to staff.',
  },
] as const

const SKIPPED = ['accounts', 'roles', 'schema', 'validation'] as const

const makePrompt = (request: string) =>
  `${request}\n\nReuse VitNode accounts and roles. Define fields in the Content Engine for storage, validation and admin forms. Test guest and staff access.\n\nStart with https://vitnode.com/docs/content-engine and show me your plan.`

export const AiDemo = () => {
  const t = useTranslations('site.solutions.demos.ai')
  const [picked, setPicked] = useState(0)
  const [drafts, setDrafts] = useState(() =>
    projects.map(({ request }) => makePrompt(request)),
  )
  const [copied, setCopied] = useState(false)
  const promptId = useId()
  const project = projects[picked]
  const prompt = drafts[picked]

  const update = (text: string) => {
    setDrafts(drafts.map((draft, index) => (index === picked ? text : draft)))
    setCopied(false)
  }

  return (
    <div className="sa-demo">
      <div className="sa-workspace">
        <div
          aria-label={t('examples_label')}
          className="sa-options"
          role="group"
        >
          {projects.map(({ id, Icon }, index) => (
            <button
              aria-pressed={picked === index}
              key={id}
              onClick={() => {
                setPicked(index)
                setCopied(false)
              }}
              type="button"
            >
              <Icon aria-hidden className="size-4" />
              {t(`projects.${id}.name`)}
            </button>
          ))}
        </div>

        <div className="sa-split">
          <div className="sa-sheet">
            <div className="sa-heading">
              <strong>{t('handles')}</strong>
              <Pet
                className="h-16 w-14 shrink-0"
                state={copied ? 'celebrate' : 'building'}
              />
            </div>
            <ul aria-label={t('skip_label')} key={project.id}>
              {[
                ...SKIPPED.map((item) => t(`skipped.${item}`)),
                t(`projects.${project.id}.form`),
              ].map((item, index) => (
                <li key={item} style={{ animationDelay: `${index * 65}ms` }}>
                  <CheckIcon
                    aria-hidden
                    className="size-4 shrink-0 text-success"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div aria-live="polite" className="sa-task">
              <span>{t('for_agent')}</span>
              <strong>{t(`projects.${project.id}.feature`)}</strong>
            </div>
          </div>
          <div className="sa-editor">
            <div className="sa-heading">
              <label htmlFor={promptId}>
                <PencilLineIcon aria-hidden className="size-4" />
                {t('edit')}
              </label>
              <button
                aria-label={t('reset_label', {
                  name: t(`projects.${project.id}.name`),
                })}
                disabled={prompt === makePrompt(project.request)}
                onClick={() => update(makePrompt(project.request))}
                title={t('reset')}
                type="button"
              >
                <ArrowCounterClockwiseIcon aria-hidden className="size-4" />
              </button>
            </div>
            <textarea
              id={promptId}
              key={project.id}
              lang="en"
              onChange={(event) => update(event.target.value)}
              placeholder={t('placeholder')}
              spellCheck={false}
              value={prompt}
            />
            <CopyButton
              animation="icon"
              className="min-h-11 rounded-full px-5"
              content={prompt}
              copied={copied}
              disabled={!prompt.trim()}
              onCopiedChange={setCopied}
              variant="default"
            >
              {t('copy')}
            </CopyButton>
          </div>
        </div>
      </div>
    </div>
  )
}
