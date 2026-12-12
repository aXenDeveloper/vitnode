import { Slider } from '@vitnode/core/components/ui/slider'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import { cn } from 'cn'
import { useId } from 'react'
import { useTranslations } from 'use-intl'

import type { AiFeatureKey } from '@/site/home/ai-features'
import type { Eyes } from '@/site/home/illustrations/tabby-poses'

import { AI_FEATURES, AI_PROVIDERS } from '@/site/home/ai-features'
import { PeekPet } from '@/site/home/illustrations/cat-moments'
import { staggerStyle } from '@/site/marketing/shared'

export const AI_MAX_BUDGET = 20

const BUBBLES = [0, 1, 2, 3, 4, 5]
const SCALE = [0, 5, 10, 15, 20]

/** Two periods of a wave, drawn top to bottom, for the liquid's front edge. */
const WAVE =
  'M0 0 H8 C16 6 16 14 8 20 C0 26 0 34 8 40 C16 46 16 54 8 60 C0 66 0 74 8 80 H0 Z'

/** Tabby watches the budget over the strip's edge: dozing at $0, pleased when it is full. */
const eyesAt = (budget: number): Eyes => {
  if (budget === 0) return 'sleepy'

  return budget === AI_MAX_BUDGET ? 'happy' : 'open'
}

/** Along the right half of the strip's edge, clear of the heading above it. */
const PEEK_SPOTS = [0.94, 0.72, 0.83] as const

/**
 * The one monthly budget, as a tank. The budget is a liquid: drag the handle
 * and it pours in or drains with a slosh, its front edge ripples and bubbles
 * rise through it. The tank is the slider; its track is hidden and its thumb
 * is the handle. A line names the feature that is using the budget, and Tabby
 * looks over the strip's top edge and watches it. At $0 the tank is empty and
 * the logos dim.
 */
export const AiBudget = ({
  active,
  budget,
  className,
  formatter,
  lastEvent,
  onChange,
  spent = 0,
}: {
  /** The feature on show; it is the one "using" the budget. */
  active: AiFeatureKey
  budget: number
  className?: string
  formatter: Intl.NumberFormat
  /** Most recent interactive demo charge event, shown live beside the tank. */
  lastEvent?: null | string
  onChange: (budget: number) => void
  /** Cumulative micro-spend from the interactive demo below, in USD. */
  spent?: number
}) => {
  const t = useTranslations('site.home.ai')
  const labelId = useId()
  const isPaused = budget === 0
  const part = budget / AI_MAX_BUDGET

  return (
    <div
      className={cn(
        'mk-ai-budget mk-cat-block mk-ai-surface bg-card flex flex-col gap-5 rounded-2xl p-5 lg:flex-row lg:items-center lg:gap-8 lg:px-6',
        className,
      )}
      data-paused={isPaused ? '' : undefined}
    >
      <p className="sr-only">{t('diagram')}</p>

      <div className="flex shrink-0 flex-col gap-3 lg:w-36">
        <div className="flex items-baseline justify-between gap-4 lg:flex-col lg:items-start lg:gap-1">
          <span className="text-sm font-medium" id={labelId}>
            {t('budget.label')}
          </span>
          <span className="flex items-baseline gap-1.5">
            <SlidingNumber
              className="text-3xl font-semibold tracking-tight"
              formatter={formatter}
              value={budget}
            />
            <span className="text-muted-foreground text-sm">
              {t('budget.unit')}
            </span>
          </span>
        </div>
        <span aria-hidden className="hidden gap-1.5 select-none lg:flex">
          {AI_PROVIDERS.map(({ key, logo }) => (
            <span
              className="mk-ai-logo flex size-8 items-center justify-center rounded-lg bg-white"
              key={key}
            >
              <img
                alt=""
                className="size-4 object-contain"
                height={16}
                src={logo}
                width={16}
              />
            </span>
          ))}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="mk-ai-tank bg-foreground/8 relative h-16 overflow-hidden rounded-2xl">
          <div
            aria-hidden
            className="mk-ai-tank-liquid absolute inset-0"
            style={{ '--mk-ai-part': part } as React.CSSProperties}
          >
            <span className="mk-ai-tank-body absolute inset-y-0 right-0" />
            <svg
              className="mk-ai-tank-edge absolute top-0 left-full h-full w-4"
              preserveAspectRatio="none"
              viewBox="0 0 16 40"
            >
              <path className="mk-anim-ai-tank-wave fill-primary" d={WAVE} />
            </svg>
            {BUBBLES.map((bubble) => (
              <span
                className="mk-ai-tank-bubble mk-anim-ai-tank-bubble absolute bottom-0 size-1.5 rounded-full bg-white/60"
                key={bubble}
                style={{
                  ...staggerStyle(bubble),
                  right: `${6 + bubble * 15}%`,
                }}
              />
            ))}
          </div>
          <Slider
            aria-labelledby={labelId}
            className="absolute inset-0 flex items-center **:data-[slot=slider-range]:bg-transparent **:data-[slot=slider-thumb]:h-10 **:data-[slot=slider-thumb]:w-2.5 **:data-[slot=slider-thumb]:rounded-full **:data-[slot=slider-thumb]:border-white **:data-[slot=slider-thumb]:bg-white **:data-[slot=slider-track]:h-16 **:data-[slot=slider-track]:bg-transparent"
            max={AI_MAX_BUDGET}
            onValueChange={(value) => {
              onChange(typeof value === 'number' ? value : value[0])
            }}
            value={[budget]}
          />
        </div>
        <div
          aria-hidden
          className="text-muted-foreground flex justify-between text-xs tabular-nums select-none"
        >
          {SCALE.map((value) => (
            <span key={value}>{formatter.format(value)}</span>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 select-none lg:w-56 lg:shrink-0">
        <p
          aria-hidden
          className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs"
        >
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              isPaused ? 'bg-muted-foreground' : 'mk-anim-ai-live bg-primary',
            )}
          />
          <span className="shrink-0 whitespace-nowrap">
            {isPaused ? t('budget.waiting') : t('budget.using')}
          </span>
          <span className="text-foreground grid min-w-0 font-medium">
            {AI_FEATURES.map(({ Icon, key }) => (
              <span
                className="mk-swap flex items-center gap-1.5"
                data-active={key === active ? '' : undefined}
                key={key}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate">{t(`features.${key}.label`)}</span>
              </span>
            ))}
          </span>
        </p>
        <p
          aria-live="polite"
          className="text-muted-foreground flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums"
        >
          <span className="truncate">
            {lastEvent ??
              t('budget.demo_spend', { amount: formatter.format(spent) })}
          </span>
          {spent > 0 ? (
            <span className="text-primary shrink-0">
              {t('budget.used', { amount: formatter.format(spent) })}
            </span>
          ) : null}
        </p>
      </div>

      {/* Only where the strip sits under empty space: on phones a line of text stands above it. */}
      <PeekPet
        className="hidden lg:block"
        eyes={eyesAt(budget)}
        spots={PEEK_SPOTS}
      />
    </div>
  )
}
