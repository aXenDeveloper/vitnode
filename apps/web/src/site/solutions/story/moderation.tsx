import type { PhosphorIcon } from '@vitnode/core/components/ui/phosphor'

import { Pet } from '@vitnode/core/components/pet/pet'
import {
  ActionSwapIcon,
  ActionSwapText,
} from '@vitnode/core/components/ui/action-swap'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { ArrowRightIcon } from '@vitnode/core/icons/arrow-right'
import { ArrowUUpLeftIcon } from '@vitnode/core/icons/arrow-u-up-left'
import { CheckIcon } from '@vitnode/core/icons/check'
import { CheckCircleIcon } from '@vitnode/core/icons/check-circle'
import { EyeIcon } from '@vitnode/core/icons/eye'
import { EyeSlashIcon } from '@vitnode/core/icons/eye-slash'
import { FlagIcon } from '@vitnode/core/icons/flag'
import { TrayIcon } from '@vitnode/core/icons/tray'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { SceneAvatar, Variant } from '@/site/home/illustrations/bento/scene'

import './moderation.css'

const reports = [
  { id: '42', author: 'Kiti' },
  { id: '43', author: 'Maya Rose' },
  { id: '44', author: 'Leo Park' },
] as const

type Decision = 'hide' | 'keep'

const ReviewAction = ({
  icon: Icon,
  label,
  onClick,
}: {
  icon: PhosphorIcon
  label: string
  onClick: () => void
}) => (
  <button aria-label={label} onClick={onClick} type="button">
    <ActionSwapIcon value={label}>
      <Icon aria-hidden />
    </ActionSwapIcon>
    <ActionSwapText value={label}>{label}</ActionSwapText>
  </button>
)

export const ModerationDemo = () => {
  const t = useTranslations('site.solutions.demos.moderation')
  const [picked, setPicked] = useState(0)
  const [decisions, setDecisions] = useState<Partial<Record<string, Decision>>>(
    {},
  )
  const report = reports[picked]
  const decision = decisions[report.id]
  const next = reports.findIndex(({ id }) => !decisions[id])
  const open = reports.filter(({ id }) => !decisions[id]).length
  const decide = (outcome?: Decision) =>
    setDecisions({ ...decisions, [report.id]: outcome })
  const reset = () => {
    setDecisions({})
    setPicked(0)
  }
  return (
    <div className="review-demo">
      <div className="review-panel">
        <div className="review-bar">
          <div className="flex items-center gap-2">
            <TrayIcon aria-hidden className="size-5" />
            {t('title')}
          </div>
          <div className="text-muted-foreground flex items-center gap-1.5 text-sm font-medium tabular-nums">
            <SlidingNumber value={open} /> {t('open', { count: open })}
          </div>
          <button
            aria-label={t('reset')}
            className="review-reset"
            onClick={reset}
            type="button"
          >
            <ArrowCounterClockwiseIcon aria-hidden className="size-4" />
          </button>
        </div>
        <div className="review-grid">
          <div aria-label={t('select')} className="review-queue" role="group">
            {reports.map((item, index) => (
              <button
                aria-pressed={picked === index}
                key={item.id}
                onClick={() => setPicked(index)}
                type="button"
              >
                {decisions[item.id] ? (
                  <CheckCircleIcon
                    aria-hidden
                    className="text-success size-4"
                  />
                ) : (
                  <FlagIcon aria-hidden className="text-warn size-4" />
                )}
                <span>
                  #{item.id}
                  <span className="sr-only">
                    {' '}
                    {t(decisions[item.id] ? 'status.resolved' : 'status.open')}
                  </span>
                </span>
                <strong>{t(`reports.${item.id}.title`)}</strong>
              </button>
            ))}
          </div>
          <div className="review-main">
            <div className="review-item" key={report.id}>
              <div className="flex items-center gap-3">
                {picked === 0 ? (
                  <Pet
                    className="size-14 shrink-0"
                    state={
                      !decision
                        ? 'hello'
                        : decision === 'keep'
                          ? 'celebrate'
                          : 'oops'
                    }
                  />
                ) : (
                  <SceneAvatar
                    className={
                      picked === 1
                        ? 'size-12 bg-emerald-100 text-emerald-900'
                        : 'size-12 bg-amber-100 text-amber-900'
                    }
                    initial={report.author.charAt(0)}
                  />
                )}
                <div className="grid gap-0.5">
                  <strong className="font-semibold">{report.author}</strong>
                  <span className="text-muted-foreground text-sm">
                    {t(`reports.${report.id}.source`)}
                  </span>
                </div>
              </div>
              <blockquote className="review-post grid">
                {reports.map((item) => (
                  <Variant key={item.id} shown={item === report}>
                    {t(`reports.${item.id}.quote`)}
                  </Variant>
                ))}
              </blockquote>
              <div className="review-reason">
                <strong className="flex items-center gap-2 font-medium">
                  <FlagIcon aria-hidden className="text-warn size-4" />
                  {t(`reports.${report.id}.reason`)}
                </strong>
                <span className="text-muted-foreground grid">
                  {reports.map((item) => (
                    <Variant key={item.id} shown={item === report}>
                      {t(`reports.${item.id}.note`)}
                    </Variant>
                  ))}
                </span>
              </div>
            </div>
            <div className="review-result" role="status">
              {decision ? (
                <span className="flex items-center gap-2" key={decision}>
                  <CheckIcon
                    aria-hidden
                    className="text-success size-5 shrink-0"
                  />
                  <span>
                    <strong>
                      {t(decision === 'hide' ? 'hidden' : 'kept')}
                    </strong>{' '}
                    {t(`reports.${report.id}.${decision}`)}
                  </span>
                </span>
              ) : (
                <span className="text-muted-foreground">{t('question')}</span>
              )}
            </div>
            <div className="review-actions">
              <ReviewAction
                icon={decision ? ArrowUUpLeftIcon : EyeSlashIcon}
                label={t(decision ? 'undo' : 'hide')}
                onClick={() => decide(decision ? undefined : 'hide')}
              />
              <ReviewAction
                icon={
                  !decision
                    ? EyeIcon
                    : next < 0
                      ? ArrowCounterClockwiseIcon
                      : ArrowRightIcon
                }
                label={t(!decision ? 'keep' : next < 0 ? 'replay' : 'next')}
                onClick={() => {
                  if (!decision) decide('keep')
                  else if (next < 0) reset()
                  else setPicked(next)
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
