import { cn } from 'cn'

import type { AiFeatureKey } from '@/site/home/ai-features'
import type { ScreenKey } from '@/site/marketing/screens'

import { AI_FEATURES } from '@/site/home/ai-features'
import { SCREEN_SIZE, SCREENS } from '@/site/marketing/screens'

/** A rectangle of a 1600x866 capture, in the capture's own pixels. */
export interface CaptureRect {
  h: number
  w: number
  x: number
  y: number
}

/**
 * One whole component of the app, cut out of a real capture along the
 * component's own edges. A cut that slices through text or a control reads
 * as a mistake, so `rect` follows the component's border exactly.
 */
export interface FragmentCut {
  alt: string
  /** The component's corner radius, in capture pixels. */
  radius: number
  rect: CaptureRect
  /** The capture. Without `light` the dark one is shown in both themes. */
  src: { dark: string; light?: string }
  /** A part of the component that stands above its top edge, such as a forum's icon tile. */
  tab?: CaptureRect
}

/** The capture of one marketing screen, in both themes. */
export const screenSource = (key: ScreenKey): FragmentCut['src'] => ({
  dark: SCREENS[key].dark.large,
  light: SCREENS[key].light.large,
})

/** The capture of one AI feature on the home page; those exist in the dark theme only. */
export const aiWindowSource = (key: AiFeatureKey): FragmentCut['src'] => {
  const feature = AI_FEATURES.find((entry) => entry.key === key)

  if (!feature) throw new Error(`Unknown AI feature: ${key}`)

  return { dark: feature.window.large }
}

const percent = (value: number) => `${Math.round(value * 1e5) / 1e3}%`

/** Places a whole capture so that only `rect` shows through its frame. */
const cropStyle = ({ h, w, x, y }: CaptureRect): React.CSSProperties => ({
  left: percent(-x / w),
  top: percent(-y / h),
  width: percent(SCREEN_SIZE.width / w),
})

const Captures = ({
  alt,
  priority,
  rect,
  src,
}: {
  alt: string
  priority: boolean
  rect: CaptureRect
  src: FragmentCut['src']
}) => {
  const image = {
    alt,
    decoding: 'async',
    draggable: false,
    height: SCREEN_SIZE.height,
    loading: priority ? 'eager' : 'lazy',
    style: cropStyle(rect),
    width: SCREEN_SIZE.width,
  } as const

  return src.light ? (
    <>
      <img
        {...image}
        className="absolute block h-auto max-w-none select-none dark:hidden"
        src={src.light}
      />
      <img
        {...image}
        className="absolute hidden h-auto max-w-none select-none dark:block"
        src={src.dark}
      />
    </>
  ) : (
    <img
      {...image}
      className="absolute block h-auto max-w-none select-none"
      src={src.dark}
    />
  )
}

/**
 * A real piece of the app without the rest of its screen, on a raised card.
 * It fills the width it is given and keeps the component's proportions from
 * the first paint, so nothing moves when the capture arrives. Inside an
 * element with the `dark` class it shows the dark capture.
 *
 * @example
 * <Fragment cut={TOPIC_HEADER} className="w-full max-w-xl" depth={2} />
 */
export const Fragment = ({
  className,
  cut,
  depth = 1,
  priority = false,
  style,
}: {
  className?: string
  cut: FragmentCut
  /** How far it stands off the page: 1 lies on it, 3 floats in front. */
  depth?: 1 | 2 | 3
  /** Loads it with the page, for a piece on the first screen. */
  priority?: boolean
  style?: React.CSSProperties
}) => {
  const { alt, radius, rect, src, tab } = cut

  return (
    <div
      className={cn('relative w-full', className)}
      style={{ aspectRatio: `${rect.w} / ${rect.h}`, ...style }}
    >
      {tab ? (
        <div
          aria-hidden
          className="mk-frag-tab"
          style={{
            aspectRatio: `${tab.w} / ${tab.h}`,
            left: percent((tab.x - rect.x) / rect.w),
            width: percent(tab.w / rect.w),
          }}
        >
          <Captures alt="" priority={priority} rect={tab} src={src} />
        </div>
      ) : null}
      <div
        className="mk-frag"
        data-depth={depth}
        style={{
          borderRadius: `${percent(radius / rect.w)} / ${percent(radius / rect.h)}`,
        }}
      >
        <Captures alt={alt} priority={priority} rect={rect} src={src} />
      </div>
    </div>
  )
}
