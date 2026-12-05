import { cn } from 'cn'
import { AtSign, CheckCheck, Reply, Settings2, SmilePlus } from 'lucide-react'
import { useFormatter, useTranslations } from 'use-intl'

import {
  entering,
  feedIds,
  GUTTER,
  pick,
  SceneAvatar,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const DURATIONS = [3600] as const
const ROWS = 5
const UNREAD_BEFORE = 3
const BADGE_LIMIT = 99
const FIRST_MINUTE = 9 * 60 + 41
const MINUTES_APART = 4
const TABS = ['unread', 'mentions', 'all'] as const

const ITEMS = [
  { Icon: Reply, key: 'comment', tone: 'bg-amber-400 text-amber-950' },
  { Icon: AtSign, key: 'mention', tone: 'bg-fuchsia-600 text-white' },
  { Icon: SmilePlus, key: 'reaction', tone: 'bg-teal-600 text-white' },
  { Icon: Reply, key: 'reply', tone: 'bg-rose-500 text-white' },
  { Icon: AtSign, key: 'again', tone: 'bg-sky-600 text-white' },
] as const

export const InboxScene = () => {
  const t = useTranslations('site.home.bento.notifications')
  const format = useFormatter()
  const { cycle, ref } = useLoopStep(DURATIONS)
  const unread = cycle + UNREAD_BEFORE
  const count = unread > BADGE_LIMIT ? `${BADGE_LIMIT}+` : unread
  const timeOf = (id: number) => {
    const minute = FIRST_MINUTE + id * MINUTES_APART

    return format.dateTime(
      new Date(Date.UTC(2026, 0, 5, Math.floor(minute / 60), minute % 60)),
      { hour: 'numeric', minute: '2-digit' },
    )
  }

  return (
    <div className={cn('absolute top-6 sm:top-8', GUTTER)} ref={ref}>
      <span className="bg-background dark:bg-muted flex flex-col gap-1 rounded-xl border p-1 shadow-lg">
        <span className="flex h-9 shrink-0 items-center justify-between px-2.5">
          <span className="font-medium">{t('heading')}</span>
          <Settings2 aria-hidden className="text-muted-foreground size-4" />
        </span>
        <span className="bg-foreground/5 grid h-8 shrink-0 grid-cols-3 rounded-lg p-0.5 text-xs font-medium">
          {TABS.map((tab, index) => (
            <span
              className={cn(
                'flex min-w-0 items-center justify-center gap-1.5 rounded-md px-1',
                index === 0
                  ? 'bg-card dark:bg-background shadow-sm'
                  : 'text-muted-foreground',
              )}
              key={tab}
            >
              <span className="truncate">{t(`tabs.${tab}`)}</span>
              {index === 0 ? (
                <span className="bg-foreground/10 flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 leading-none tabular-nums">
                  {count}
                </span>
              ) : null}
            </span>
          ))}
        </span>
        <span className="bg-card dark:bg-background flex h-48 shrink-0 flex-col overflow-hidden rounded-lg border p-1.5">
          <span className="text-muted-foreground flex h-6 shrink-0 items-center gap-2 px-1 text-xs font-medium">
            {t('today')}
            <span className="bg-border h-px flex-1" />
          </span>
          {feedIds(cycle, ROWS).map((id) => {
            const { Icon, key, tone } = pick(ITEMS, id)
            const subject = t(`items.${key}.subject`)

            return (
              <span
                className={cn(
                  'flex h-13 shrink-0 items-start overflow-hidden pb-1',
                  entering(id, cycle),
                )}
                key={id}
              >
                <span className="bg-primary/5 flex h-12 min-w-0 flex-1 items-start gap-2.5 rounded-md p-1.5">
                  <span className="relative shrink-0">
                    <SceneAvatar
                      className={cn('size-9 text-sm', tone)}
                      initial={t(`items.${key}.who`).charAt(0)}
                    />
                    <span className="bg-primary text-primary-foreground ring-card dark:ring-background absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full ring-2">
                      <Icon
                        aria-hidden
                        className="size-2.5"
                        strokeWidth={2.5}
                      />
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col text-sm leading-snug">
                    <span className="truncate">
                      <span className="font-semibold">
                        {t(`items.${key}.who`)}
                      </span>{' '}
                      {t(`items.${key}.action`)}
                      {subject ? (
                        <span className="font-semibold"> {subject}</span>
                      ) : null}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {timeOf(id)}
                    </span>
                  </span>
                  <span className="bg-primary mt-1 size-2.5 shrink-0 rounded-full" />
                </span>
              </span>
            )
          })}
        </span>
        <span className="flex h-8 shrink-0 items-center justify-end gap-1.5 px-2 text-xs font-medium">
          <CheckCheck aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{t('mark_all')}</span>
        </span>
      </span>
    </div>
  )
}
