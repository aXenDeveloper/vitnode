import { cn } from 'cn'
import { Flag } from 'lucide-react'
import { useTranslations } from 'use-intl'

import {
  Bar,
  EASE,
  GUTTER,
  pick,
  SceneAvatar,
  Variant,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const DURATIONS = [1500, 700, 2800] as const
const ARRIVED = 0
const CARRIED = 1
const FIRST_NUMBER = 42

const REPORTS = [
  { key: 'spam', kind: 'topic' },
  { key: 'abuse', kind: 'comment' },
  { key: 'rules', kind: 'topic' },
] as const

const COLUMNS = [
  { key: 'new', lozenge: 'bg-foreground/10 text-muted-foreground' },
  { key: 'progress', lozenge: 'bg-primary/10 text-primary' },
] as const

const CARD = 'bg-card dark:bg-muted rounded-lg border shadow-xs'
const IN_PROGRESS = 'translateX(calc(100% + 1.5rem))'
const DONE = 'translateX(calc(200% + 3rem))'

const Report = ({ id, taken }: { id: number; taken: boolean }) => {
  const t = useTranslations('site.home.bento.moderation')
  const { key, kind } = pick(REPORTS, id)

  return (
    <span className={cn('flex h-36 flex-col gap-1.5 p-3', CARD)}>
      <span className="bg-warn/10 text-warn flex h-6 w-fit max-w-full items-center gap-1 rounded-full px-2 text-xs font-medium">
        <Flag aria-hidden className="size-3 shrink-0" />
        <span className="truncate">{t(`reports.${key}.reason`)}</span>
      </span>
      <span className="line-clamp-2 text-sm leading-snug font-medium">
        {t(`reports.${key}.title`)}
      </span>
      <span className="text-muted-foreground truncate text-xs tabular-nums">
        #{FIRST_NUMBER + id} · {t(`kinds.${kind}`)}
      </span>
      <span className="text-muted-foreground mt-auto grid text-xs">
        <Variant className="flex min-w-0 items-center gap-1.5" shown={!taken}>
          <span className="border-foreground/30 size-5 shrink-0 rounded-full border border-dashed" />
          <span className="truncate">{t('unassigned')}</span>
        </Variant>
        <Variant className="flex min-w-0 items-center gap-1.5" shown={taken}>
          <SceneAvatar
            className="size-5 bg-violet-500 text-xs text-white"
            initial={t('assignee').charAt(0)}
          />
          <span className="text-foreground truncate">{t('assignee')}</span>
        </Variant>
      </span>
    </span>
  )
}

export const ReportQueueScene = () => {
  const t = useTranslations('site.home.bento.moderation')
  const { cycle, ref, step } = useLoopStep(DURATIONS)
  const counts = [step === ARRIVED ? 2 : 1, step > CARRIED ? 2 : 1]

  return (
    <div className={cn('absolute top-0', GUTTER)} ref={ref}>
      <span className="relative grid grid-cols-2 gap-2">
        {COLUMNS.map(({ key, lozenge }, index) => (
          <span
            className="bg-foreground/5 flex flex-col gap-2 rounded-xl p-2"
            key={key}
          >
            <span className="flex h-6 items-center gap-2 px-1">
              <span
                className={cn(
                  'flex h-5 items-center rounded-sm px-1.5 text-xs font-bold tracking-wide whitespace-nowrap uppercase',
                  lozenge,
                )}
              >
                {t(`columns.${key}`)}
              </span>
              <span className="text-muted-foreground text-xs font-medium tabular-nums">
                {counts[index]}
              </span>
            </span>
            <span className="border-foreground/15 h-36 shrink-0 rounded-lg border border-dashed" />
            <span
              className={cn('flex h-32 shrink-0 flex-col gap-2.5 p-3', CARD)}
            >
              <Bar className="h-5 w-16" />
              <Bar className="w-full" />
              <Bar className="w-3/5" />
            </span>
            <span className={cn('h-32 shrink-0', CARD)} />
          </span>
        ))}

        <span className="absolute inset-0 grid grid-cols-2 gap-2">
          <span className="relative">
            {[cycle - 1, cycle].map((id) => {
              const taken = id < cycle || step >= CARRIED
              const carried = id === cycle && step === CARRIED

              return (
                <span
                  className={cn(
                    'absolute inset-x-2 top-10 transition-[transform,opacity] duration-700 motion-reduce:transition-none',
                    EASE,
                    id === cycle && cycle > 0 && 'mk-arrive',
                    id < cycle ? 'opacity-0' : 'opacity-100',
                  )}
                  key={id}
                  style={{
                    transform:
                      id < cycle ? DONE : taken ? IN_PROGRESS : undefined,
                  }}
                >
                  <span
                    className={cn(
                      'block transition-[rotate,scale,box-shadow] duration-300 motion-reduce:transition-none',
                      carried
                        ? 'scale-105 rotate-2 rounded-lg shadow-lg'
                        : 'scale-100 rotate-0',
                    )}
                  >
                    <Report id={id} taken={taken && !carried} />
                  </span>
                </span>
              )
            })}
          </span>
        </span>
      </span>
    </div>
  )
}
