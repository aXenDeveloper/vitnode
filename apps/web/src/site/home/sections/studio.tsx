import {
  BriefcaseBusiness,
  Check,
  ClipboardCheck,
  Globe,
  GraduationCap,
  Languages,
  LockKeyhole,
  Package,
  PencilLine,
  Puzzle,
  Scissors,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { Brief } from '@/site/home/sections/demo'
import { Estimate, type EstimateModel } from '@/site/home/sections/estimate'

// Tasks go into the agent prompt, which stays in English.
const types = [
  [
    'jobs',
    BriefcaseBusiness,
    'Build a job board plugin with title, location and salary. Create an application page for each vacancy.',
  ],
  [
    'courses',
    GraduationCap,
    'Build a course library plugin with a lesson title, instructor and duration. Design a lesson viewer.',
  ],
  [
    'catalog',
    Package,
    'Build a product catalog plugin with a name, model and price. Design a public product page.',
  ],
] as const

const features = [
  ['drafts', PencilLine, 'Enable drafts and publishing.'],
  ['translations', Languages, 'Make the title translatable.'],
  [
    'members',
    LockKeyhole,
    'Require an authenticated member to read each entry. Enforce this on the server.',
  ],
  [
    'assistant',
    Sparkles,
    'Add a description field with managed VitNode AI actions to draft from entry fields, shorten text and flag missing details. Check editor permissions and the AI budget. Show suggestions for review and never overwrite text without approval. See https://vitnode.com/docs/dev/ai/actions.',
  ],
] as const

const tools = [
  ['write', PencilLine],
  ['shorten', Scissors],
  ['review', ClipboardCheck],
] as const

const WritingPreview = ({ type }: { type: (typeof types)[number][0] }) => {
  const t = useTranslations('site.home.studio')
  const [active, setActive] = useState<(typeof tools)[number][0]>('write')

  return (
    <div className="ce-writing grid gap-2 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <Sparkles aria-hidden className="text-primary size-4" />
        {t('assistant.preview')}
      </div>
      <div
        aria-label={t('features.assistant')}
        className="ce-tools"
        role="group"
      >
        {tools.map(([action, Icon]) => (
          <button
            aria-pressed={active === action}
            key={action}
            onClick={() => setActive(action)}
            type="button"
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            {t(`assistant.${action}`)}
          </button>
        ))}
      </div>
      <div className="ce-suggestion grid leading-relaxed">
        {tools.map(([action]) => (
          <span
            className={action === active ? 'ce-in' : 'invisible'}
            key={`${type}-${action}`}
          >
            {t(`types.${type}.${action}`)}
          </span>
        ))}
      </div>
    </div>
  )
}

export const Studio = ({ model }: { model: EstimateModel }) => {
  const t = useTranslations('site.home.studio')
  const [selected, select] = useState(0)
  const [enabled, setEnabled] = useState([true, true, false, true])
  const [draft, localized, privateEntry, assistant] = enabled
  const [type, TypeIcon, sampleTask] = types[selected]
  const done = enabled.every(Boolean)
  const task = [
    sampleTask,
    ...features
      .filter((_, index) => enabled[index])
      .map(([, , detail]) => detail),
    privateEntry ? '' : 'Make published entries public.',
    'Test access for guests, members and staff.',
  ]
    .filter(Boolean)
    .join(' ')
  const name = t(`types.${type}.name`)

  return (
    <div className="vn-wrap grid gap-8">
      <div className="ce-studio">
        <div className="grid min-w-0 gap-5">
          <span className="vn-kicker">
            <Puzzle aria-hidden />
            {t('kicker')}
          </span>
          <h2 id="studio-title">
            {t('title')}
            <br />
            <span>{t('accent')}</span>
          </h2>
          <p>{t('description')}</p>
          <div aria-label={t('types_label')} className="ce-types" role="group">
            {types.map(([id, Icon], index) => (
              <button
                aria-pressed={selected === index}
                key={id}
                onClick={() => select(index)}
                type="button"
              >
                <Icon aria-hidden />
                {t(`types.${id}.label`)}
              </button>
            ))}
          </div>
          <div
            aria-label={t('features_label')}
            className="vn-switches"
            role="group"
          >
            {features.map(([id, Icon], index) => (
              <button
                aria-checked={enabled[index]}
                key={id}
                onClick={() =>
                  setEnabled(
                    enabled.map((value, position) =>
                      index === position ? !value : value,
                    ),
                  )
                }
                role="switch"
                type="button"
              >
                <Icon aria-hidden />
                {t(`features.${id}`)}
                <span aria-hidden className="vn-switch" />
              </button>
            ))}
          </div>
        </div>
        <div className="ce-preview" data-kind={selected}>
          <div className="ce-sheet bg-card text-card-foreground">
            <div className="flex items-center justify-between gap-3 border-b px-5">
              <div className="flex items-center gap-2 text-sm font-medium">
                <TypeIcon aria-hidden className="size-5" />
                AdminCP · {t(`types.${type}.label`)}
              </div>
              <HomePet
                className="h-16 w-14 shrink-0"
                state={done ? 'celebrate' : 'coding'}
              />
            </div>
            <div aria-live="polite" className="grid gap-4 p-4 sm:gap-5 sm:p-7">
              <div className="grid gap-2">
                <span className="flex items-center justify-between text-sm font-medium">
                  {t('field_title')}
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Languages aria-hidden className="size-4" />
                    {t(localized ? 'translatable' : 'one_language')}
                  </span>
                </span>
                <strong className="ce-field ce-in" key={name}>
                  {name}
                </strong>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {([1, 2] as const).map((field) => (
                  <div
                    className="ce-in grid gap-2 text-sm"
                    key={`${type}-${field}`}
                  >
                    <span>{t(`types.${type}.field${field}`)}</span>
                    <span className="ce-field">
                      {t(`types.${type}.value${field}`)}
                    </span>
                  </div>
                ))}
              </div>
              {assistant && <WritingPreview type={type} />}
              <div className="grid gap-3 border-t pt-5 text-sm">
                <span className="flex items-center gap-2">
                  {privateEntry ? (
                    <LockKeyhole aria-hidden className="size-4" />
                  ) : (
                    <Globe aria-hidden className="size-4" />
                  )}
                  {t(privateEntry ? 'members_only' : 'public')}
                </span>
                <span className="flex items-center gap-2">
                  <Check aria-hidden className="text-success size-4" />
                  {t(draft ? 'save_draft' : 'publish_on_save')}
                </span>
              </div>
            </div>
          </div>
          <span
            className="grid place-items-center text-center text-sm font-medium max-sm:min-h-10"
            role="status"
          >
            {t(done ? 'approved' : 'sample')}
          </span>
        </div>
        <Brief task={task} />
      </div>
      <Estimate model={model} />
    </div>
  )
}
