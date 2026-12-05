import { cn } from 'cn'
import { Check, CircleCheck, CreditCard } from 'lucide-react'
import { useFormatter, useTranslations } from 'use-intl'

import {
  Bar,
  entering,
  feedIds,
  GUTTER,
  pick,
  SceneAvatar,
  SURFACE,
  Variant,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const DURATIONS = [1400, 1300, 3200] as const
const PRESSED = 1
const PAID = 2
const ROWS = 7

const PRODUCTS = [
  { cents: 9600, key: 'annual', tone: 'bg-sky-600 text-white' },
  { cents: 1200, key: 'pass', tone: 'bg-emerald-600 text-white' },
  { cents: 4500, key: 'workshop', tone: 'bg-orange-500 text-white' },
] as const

export const PaymentReceivedScene = () => {
  const t = useTranslations('site.home.bento.earn')
  const format = useFormatter()
  const { cycle, ref, step } = useLoopStep(DURATIONS)
  const current =
    ((cycle % PRODUCTS.length) + PRODUCTS.length) % PRODUCTS.length
  const owned = step === PAID
  const latest = cycle * 2 + Math.min(step, PAID) - 1
  const started = cycle > 0 || step < PAID
  const money = (cents: number) =>
    format.number(cents / 100, { currency: 'USD', style: 'currency' })

  return (
    <div
      className={cn(
        'absolute top-0 flex flex-col gap-3 @xl:flex-row @xl:gap-4',
        GUTTER,
      )}
      ref={ref}
    >
      <span className="flex shrink-0 flex-col gap-3 @xl:w-72">
        <span className={cn('flex flex-col overflow-hidden', SURFACE)}>
          <span className="flex flex-col gap-2.5 p-4">
            <span className="grid text-sm font-medium">
              {PRODUCTS.map(({ key }, index) => (
                <Variant key={key} shown={index === current}>
                  {t(`products.${key}.name`)}
                </Variant>
              ))}
            </span>
            <Bar className="w-4/5" />
            <Bar className="w-1/2" />
            <span className="mt-1 grid text-2xl font-semibold tracking-tight tabular-nums">
              {PRODUCTS.map(({ cents, key }, index) => (
                <Variant key={key} shown={index === current}>
                  {money(cents)}
                </Variant>
              ))}
            </span>
            <span className="text-muted-foreground flex items-center gap-2 text-xs">
              {t('pay_with')}
              <span className="text-foreground flex h-6 items-center gap-1.5 rounded-md border px-2 font-medium">
                <span className="border-primary flex size-3 items-center justify-center rounded-full border">
                  <span className="bg-primary size-1.5 rounded-full" />
                </span>
                Stripe
              </span>
            </span>
          </span>
          <span className="bg-muted/50 dark:bg-foreground/5 grid h-13 shrink-0 items-center border-t px-4">
            <Variant shown={!owned}>
              <span
                className={cn(
                  'bg-primary text-primary-foreground flex h-8 w-fit items-center gap-2 rounded-md px-3 text-sm font-medium transition-transform duration-150 ease-out motion-reduce:transition-none',
                  step === PRESSED ? 'scale-97' : 'scale-100',
                )}
              >
                <CreditCard aria-hidden className="size-4" />
                {t('buy')}
              </span>
            </Variant>
            <Variant shown={owned}>
              <span className="bg-success/10 text-success flex h-6 w-fit items-center gap-1.5 rounded-full px-2.5 text-xs font-medium">
                <Check aria-hidden className="size-3" />
                {t('owned')}
              </span>
            </Variant>
          </span>
        </span>
        <span
          className={cn(
            'hidden h-40 shrink-0 flex-col gap-2.5 p-4 @xl:flex',
            SURFACE,
          )}
        >
          <Bar className="w-2/5" />
          <Bar className="w-4/5" />
        </span>
      </span>

      <span
        className={cn('flex min-w-0 flex-1 flex-col overflow-hidden', SURFACE)}
      >
        <span className="flex h-11 shrink-0 items-center justify-between gap-3 px-4 text-sm font-medium">
          {t('activity')}
          <span className="text-muted-foreground text-xs font-normal">
            AdminCP
          </span>
        </span>
        {feedIds(latest, ROWS).map((id) => {
          const order = Math.floor(id / 2)
          const { key, tone } = pick(PRODUCTS, order)
          const paid = Math.abs(id % 2) === 1
          const buyer = t(`products.${key}.buyer`)

          return (
            <span
              className={cn(
                'flex h-12 shrink-0 items-center gap-2.5 overflow-hidden border-t px-4 text-sm',
                started && entering(id, latest),
              )}
              key={id}
            >
              <SceneAvatar
                className={cn('size-6 text-xs', tone)}
                initial={buyer.charAt(0)}
              />
              <span className="shrink-0 font-medium">{buyer}</span>
              <span
                className={cn(
                  'flex min-w-0 items-center gap-1.5',
                  paid ? 'text-success' : 'text-muted-foreground',
                )}
              >
                {paid ? (
                  <CircleCheck aria-hidden className="size-3.5 shrink-0" />
                ) : null}
                <span className="truncate">
                  {t(paid ? 'succeeded' : 'started')}
                </span>
              </span>
              <span className="text-muted-foreground ml-auto hidden shrink-0 truncate text-xs @2xl:block">
                {t(`products.${key}.name`)}
              </span>
              <span className="bg-foreground/5 text-muted-foreground ml-auto flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium @2xl:ml-0">
                {t('area')}
              </span>
            </span>
          )
        })}
      </span>
    </div>
  )
}
