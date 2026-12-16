import { cn } from 'cn'
import { useTranslations } from 'use-intl'

import type { ScreenKey } from '@/site/marketing/screens'

import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

import { WindowBar } from './admin-sidebar'

/** The bright region of a screen, as percentages cut from each side of the frame. */
export interface Spot {
  b: number
  l: number
  r: number
  t: number
}

const Shots = ({
  active,
  isDecorative,
  priority,
  screens,
}: {
  active: ScreenKey
  isDecorative: boolean
  priority: boolean
  screens: readonly ScreenKey[]
}) => {
  const t = useTranslations('site.screens')

  return screens.map((key) => (
    <div
      aria-hidden={isDecorative || key !== active}
      className="mk-swap"
      data-active={key === active ? '' : undefined}
      key={key}
    >
      <ScreenShot
        alt={isDecorative ? '' : t(key)}
        priority={priority && key === active}
        screen={SCREENS[key]}
        zoom={!isDecorative && key === active}
      />
    </div>
  ))
}

/** Where the label of a bright region stands: above it, below it or in its corner. */
const chipPlace = (spot: Spot) => {
  if (spot.t >= 14) return 'above'

  return spot.b >= 14 ? 'below' : 'inside'
}

/**
 * A browser window with one whole screen of the app. `screens` are all the
 * screens it can show and `active` the one on view; they cross-fade. With a
 * `spot`, the rest of the screen is washed out and that region stays bright.
 */
export const HubWindow = ({
  active,
  chip,
  className,
  priority = false,
  screens,
  spot,
}: {
  active: ScreenKey
  /** The label that rides on the bright region. */
  chip?: string
  className?: string
  priority?: boolean
  screens: readonly ScreenKey[]
  spot?: Spot
}) => (
  <div
    className={cn(
      'bg-card min-w-0 overflow-hidden rounded-2xl border shadow-xl',
      className,
    )}
  >
    <WindowBar>{SCREENS[active].url}</WindowBar>
    <div
      className="mk-hub-spot bg-background w-full"
      style={
        spot
          ? ({
              '--mk-hub-b': spot.b,
              '--mk-hub-l': spot.l,
              '--mk-hub-r': spot.r,
              '--mk-hub-t': spot.t,
            } as React.CSSProperties)
          : undefined
      }
    >
      <div className="mk-hub-spot-stack">
        <Shots
          active={active}
          isDecorative={false}
          priority={priority}
          screens={screens}
        />
      </div>
      {spot ? (
        <>
          <div className="mk-hub-spot-veil" />
          <div aria-hidden className="mk-hub-spot-glow">
            <div className="mk-hub-spot-clip">
              <Shots
                active={active}
                isDecorative
                priority={priority}
                screens={screens}
              />
            </div>
          </div>
          {chip ? (
            <span
              aria-hidden
              className="mk-hub-spot-chip bg-primary text-primary-foreground flex h-6 items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap shadow-lg"
              data-place={chipPlace(spot)}
            >
              {chip}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  </div>
)
