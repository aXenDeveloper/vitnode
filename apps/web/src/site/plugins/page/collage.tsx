import { cn } from 'cn'
import { useEffect, useRef } from 'react'

import { Fragment } from '@/site/marketing/fragment'

import type { CollageSpec, Place } from './types'

const percent = (value: number) => `${Math.round(value * 1000) / 1000}%`

const placeVars = (
  size: 'lg' | 'sm',
  place: Place | undefined,
  height: number,
) =>
  place
    ? {
        [`--mk-plugin-w-${size}`]: percent(place.w),
        [`--mk-plugin-x-${size}`]: percent(place.x),
        [`--mk-plugin-y-${size}`]: percent((place.y / height) * 100),
      }
    : {}

/**
 * Tells the element how far a mouse is from its middle, as `--mk-plugin-px`
 * and `--mk-plugin-py` between -1 and 1, once per frame. The pieces inside
 * lean by their own depth in CSS, so no render runs while the pointer moves.
 */
export const useLean = <T extends HTMLElement>() => {
  const ref = useRef<T>(null)
  const frame = useRef(0)

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
    },
    [],
  )

  const lean = (x: number, y: number) => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      ref.current?.style.setProperty('--mk-plugin-px', x.toFixed(3))
      ref.current?.style.setProperty('--mk-plugin-py', y.toFixed(3))
    })
  }

  return {
    onPointerLeave: () => {
      lean(0, 0)
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (event.pointerType !== 'mouse') return

      const box = event.currentTarget.getBoundingClientRect()

      lean(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        ((event.clientY - box.top) / box.height) * 2 - 1,
      )
    },
    ref,
  }
}

/**
 * Real fragments of the app overlapping at different depths. The collage
 * holds its final height before any image loads and every piece stands on
 * it in percent, so the whole thing scales with its column. Pieces are placed
 * by position because the overlap is the point; a grid cannot give one.
 *
 * `raise`: the piece under a mouse rises 6px on a longer shadow.
 * `lean`: every piece follows the pointer by its depth (feed it with
 * `useLean` on an ancestor) and the one under it comes forward, same size.
 */
export const Collage = ({
  className,
  mode,
  priority = false,
  spec,
}: {
  className?: string
  mode: 'lean' | 'raise'
  priority?: boolean
  spec: CollageSpec
}) => (
  <div
    className={cn('mk-plugin-collage', className)}
    data-mode={mode}
    style={
      {
        '--mk-plugin-h-lg': spec.height.lg,
        '--mk-plugin-h-sm': spec.height.sm,
      } as React.CSSProperties
    }
  >
    {spec.pieces.map((piece) => (
      <div
        className="mk-plugin-piece"
        data-lg={piece.lg ? undefined : 'off'}
        data-sm={piece.sm ? undefined : 'off'}
        key={piece.id}
        style={
          {
            '--mk-plugin-depth': piece.depth ?? 0,
            '--mk-plugin-z': piece.z,
            ...placeVars('lg', piece.lg, spec.height.lg),
            ...placeVars('sm', piece.sm, spec.height.sm),
          } as React.CSSProperties
        }
      >
        <Fragment cut={piece.cut} depth={2} priority={priority} />
      </div>
    ))}
  </div>
)
