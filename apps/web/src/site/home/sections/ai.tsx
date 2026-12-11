import { cn } from 'cn'
import { Pause, Play, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'

import type { AiFeature, AiFeatureKey, AiSpot } from '@/site/home/ai-features'
import type { AiChargeEvent } from '@/site/home/illustrations/ai-interactive-demo'

import { AI_FEATURES } from '@/site/home/ai-features'
import { AiBudget } from '@/site/home/illustrations/ai-budget'
import {
  AiInteractiveDemo,
  isInteractiveAiKey,
} from '@/site/home/illustrations/ai-interactive-demo'
import { useAutoAdvance } from '@/site/home/use-auto-advance'
import { WindowDots } from '@/site/marketing/screen-frame'
import { SCREEN_SIZE, SCREEN_SMALL_WIDTH } from '@/site/marketing/screens'
import {
  headingMark,
  MarketingSection,
  SectionHeading,
} from '@/site/marketing/shared'

const START_BUDGET = 5

const SHOT_SIZES = '(min-width: 1024px) 50rem, 100vw'

/** The bright region, as the four insets `clip-path: inset()` wants. */
const spotInsets = ({ h, w, x, y }: AiSpot) =>
  ({
    '--mk-ai-b': `${Math.max(0, 100 - y - h)}%`,
    '--mk-ai-l': `${x}%`,
    '--mk-ai-r': `${Math.max(0, 100 - x - w)}%`,
    '--mk-ai-t': `${y}%`,
  }) as React.CSSProperties

/**
 * Where the label chip stands: above the spot when there is room, under it
 * when the spot starts at the top, and beside its top corner when the spot
 * fills the frame's height.
 */
const chipPlace = ({ h, x, y }: AiSpot) => {
  if (y >= 22) return { dx: '0rem', dy: '-2.25rem', isBeside: false, x, y }
  if (y + h <= 78)
    return { dx: '0rem', dy: '0.5rem', isBeside: false, x, y: y + h }

  return { dx: '-0.5rem', dy: '0.5rem', isBeside: true, x, y }
}

/**
 * All six screens in one cell. The stack is drawn twice, dimmed and bright,
 * and both switch in step so the bright copy stays in register.
 */
const Shots = ({
  activeKey,
  isDecorative,
}: {
  activeKey: AiFeatureKey
  isDecorative: boolean
}) => {
  const t = useTranslations('site.home.ai.features')

  return AI_FEATURES.map(({ key, window }) => (
    <img
      alt={isDecorative ? '' : t(`${key}.alt`)}
      aria-hidden={isDecorative || key !== activeKey}
      className="mk-swap mk-ai-shot"
      data-active={key === activeKey ? '' : undefined}
      decoding="async"
      height={SCREEN_SIZE.height}
      key={key}
      loading="lazy"
      sizes={SHOT_SIZES}
      src={window.large}
      srcSet={`${window.small} ${SCREEN_SMALL_WIDTH}w, ${window.large} ${SCREEN_SIZE.width}w`}
      width={SCREEN_SIZE.width}
    />
  ))
}

/**
 * One browser window with the full screen of the picked feature. The screen
 * is dimmed except the part the feature is about, and that bright region
 * glides to its new place when the feature changes.
 */
const BrowserWindow = ({
  className,
  feature,
  isAutoPaused,
  isPaused,
  onCharge,
  onToggleAuto,
  ref,
  ...hoverProps
}: {
  className?: string
  feature: AiFeature
  /** The visitor stopped the features from changing by themselves. */
  isAutoPaused: boolean
  isPaused: boolean
  onCharge: (event: AiChargeEvent) => void
  onPointerEnter: (event: React.PointerEvent) => void
  onPointerLeave: () => void
  onToggleAuto: () => void
  ref?: React.Ref<HTMLDivElement>
}) => {
  const t = useTranslations('site.home.ai')
  const chip = chipPlace(feature.window.spot)
  const interactiveKey = isInteractiveAiKey(feature.key) ? feature.key : null

  return (
    <div
      className={cn(
        'mk-ai-surface bg-card min-w-0 overflow-hidden rounded-2xl',
        className,
      )}
      ref={ref}
      {...hoverProps}
    >
      <div className="bg-muted/70 flex h-10 items-center gap-3 border-b px-4">
        <WindowDots />
        <span className="bg-background text-muted-foreground min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs">
          {feature.window.url}
        </span>
        {interactiveKey ? (
          <span className="bg-primary/15 text-primary hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold sm:inline">
            Interactive
          </span>
        ) : null}
        <button
          aria-label={isAutoPaused ? t('play') : t('pause')}
          className="text-muted-foreground hover:text-foreground relative ms-auto flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ease-out before:absolute before:-inset-2 motion-reduce:hidden"
          onClick={onToggleAuto}
          title={isAutoPaused ? t('play') : t('pause')}
          type="button"
        >
          {isAutoPaused ? (
            <Play aria-hidden className="size-3.5" />
          ) : (
            <Pause aria-hidden className="size-3.5" />
          )}
        </button>
      </div>

      {interactiveKey ? (
        <div className="bg-background relative min-h-88 w-full lg:aspect-[1600/866]">
          <AiInteractiveDemo
            activeKey={interactiveKey}
            isPaused={isPaused}
            onCharge={onCharge}
          />
          <p
            className="mk-ai-notice bg-warn text-background absolute inset-x-3 bottom-3 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-relaxed font-medium"
            data-shown={isPaused ? '' : undefined}
          >
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t('budget.notice')}
          </p>
        </div>
      ) : (
        <div
          className="mk-ai-frame bg-background w-full"
          data-paused={isPaused ? '' : undefined}
        >
          <div className="mk-ai-stack">
            <Shots activeKey={feature.key} isDecorative={false} />
          </div>
          <div className="mk-ai-veil" />
          <div aria-hidden className="mk-ai-glow">
            <div className="mk-ai-spot" style={spotInsets(feature.window.spot)}>
              <Shots activeKey={feature.key} isDecorative />
            </div>
          </div>
          <span
            aria-hidden
            className="mk-ai-chip bg-primary text-primary-foreground flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold shadow-lg"
            data-beside={chip.isBeside ? '' : undefined}
            style={
              {
                '--mk-ai-cdx': chip.dx,
                '--mk-ai-cdy': chip.dy,
                '--mk-ai-cx': chip.x,
                '--mk-ai-cy': chip.y,
              } as React.CSSProperties
            }
          >
            <feature.Icon aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">
              {t(`features.${feature.key}.label`)}
            </span>
          </span>
          <p
            className="mk-ai-notice bg-warn text-background absolute inset-x-3 bottom-3 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-relaxed font-medium"
            data-shown={isPaused ? '' : undefined}
          >
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t('budget.notice')}
          </p>
        </div>
      )}
    </div>
  )
}

/** The six features. Only the picked one opens its line, on wide screens. */
const FeatureList = ({
  activeKey,
  className,
  onPick,
  ...hoverProps
}: {
  activeKey: AiFeatureKey
  className?: string
  onPick: (key: AiFeatureKey) => void
  onPointerEnter: (event: React.PointerEvent) => void
  onPointerLeave: () => void
}) => {
  const t = useTranslations('site.home.ai')

  return (
    <div
      aria-label={t('features_label')}
      className={cn(
        'grid grid-cols-2 gap-2 lg:flex lg:flex-col lg:gap-1',
        className,
      )}
      role="group"
      {...hoverProps}
    >
      {AI_FEATURES.map(({ Icon, key }) => {
        const isActive = key === activeKey

        return (
          <button
            aria-pressed={isActive}
            className={cn(
              'mk-ai-tab relative flex min-h-11 cursor-pointer touch-manipulation items-center gap-2.5 overflow-hidden rounded-2xl px-2 py-2 text-start lg:items-start lg:gap-3 lg:px-3 lg:py-2.5',
              isActive ? 'bg-card' : 'hover:bg-card/60',
            )}
            data-active={isActive ? '' : undefined}
            key={key}
            onClick={() => {
              onPick(key)
            }}
            type="button"
          >
            <span
              className={cn(
                'mk-ai-tab-icon flex size-8 shrink-0 items-center justify-center rounded-xl',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-primary/20 text-primary',
              )}
            >
              <Icon aria-hidden className="size-4" />
            </span>
            <span className="flex min-w-0 flex-col lg:pt-1.5">
              <span className="text-sm leading-tight font-semibold text-balance">
                {t(`features.${key}.label`)}
              </span>
              <span className="mk-ai-more hidden lg:grid">
                <span className="min-h-0 overflow-hidden">
                  <span className="text-muted-foreground block pt-1.5 pb-0.5 text-sm leading-relaxed text-pretty">
                    {t(`features.${key}.text`)}
                  </span>
                </span>
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export const AiSection = () => {
  const t = useTranslations('site.home.ai')
  const locale = useLocale()
  const [budget, setBudget] = useState(START_BUDGET)
  const [spent, setSpent] = useState(0)
  const [lastEvent, setLastEvent] = useState<null | string>(null)
  const [hasInteracted, setHasInteracted] = useState(false)
  const isPaused = budget === 0
  const auto = useAutoAdvance({
    count: AI_FEATURES.length,
    isHeld: isPaused || hasInteracted,
  })
  const formatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        currency: 'USD',
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: 0,
        style: 'currency',
      }),
    [locale],
  )
  const feature = AI_FEATURES[auto.index]
  const activeKey = feature.key
  const pickKey = (picked: AiFeatureKey) => {
    auto.pick(AI_FEATURES.findIndex(({ key }) => key === picked))
  }
  const handleCharge = (event: AiChargeEvent) => {
    setHasInteracted(true)
    setSpent((prev) => prev + event.cost)
    setLastEvent(event.label)
  }

  return (
    <MarketingSection id="ai" labelledBy="ai-title">
      <div
        className="dark mk-ai-panel text-foreground overflow-hidden rounded-3xl p-6 sm:p-10 lg:p-12"
        {...auto.rootProps}
      >
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-10 lg:gap-y-8">
          <div className="lg:col-span-12">
            <SectionHeading
              eyebrow={t('eyebrow')}
              id="ai-title"
              title={t.rich('title', { mark: headingMark })}
            >
              {t('description')}
            </SectionHeading>
          </div>

          <AiBudget
            active={activeKey}
            budget={budget}
            className="lg:col-span-12"
            formatter={formatter}
            lastEvent={lastEvent}
            onChange={setBudget}
            spent={spent}
          />

          <FeatureList
            activeKey={activeKey}
            className="lg:col-span-4"
            onPick={pickKey}
            {...auto.hoverProps}
          />

          <BrowserWindow
            className="lg:col-span-8"
            feature={feature}
            isAutoPaused={auto.isPaused}
            isPaused={isPaused}
            onCharge={handleCharge}
            onToggleAuto={() => {
              setHasInteracted(false)
              auto.togglePause()
            }}
            ref={auto.viewRef}
            {...auto.hoverProps}
          />

          <p
            // Announced only while the rotation is stopped: a live region that
            // changes every few seconds talks over a screen reader nonstop.
            aria-live={auto.isPaused ? 'polite' : 'off'}
            className="text-muted-foreground grid text-sm leading-relaxed text-pretty lg:hidden"
          >
            {AI_FEATURES.map(({ key }) => (
              <span
                className="mk-swap"
                data-active={key === activeKey ? '' : undefined}
                key={key}
              >
                {t(`features.${key}.text`)}
              </span>
            ))}
          </p>
        </div>
      </div>
    </MarketingSection>
  )
}
