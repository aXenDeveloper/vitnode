import { useEffect, useRef, useState } from 'react'

/** Caps one frame's step, so a tab coming back from the background does not skip ahead. */
export const MAX_FRAME_MS = 64
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
/** How long the visitor keeps an item after picking it themselves. */
export const RESUME_MS = 4000
/**
 * How long an item stays before the next one takes over by itself. Shared by
 * every self-running part of the home page so they keep one pace.
 */
export const AUTO_STEP_MS = 3000

/**
 * Steps through `count` items by itself, one every few seconds, and never
 * reaches an end. It waits while the pointer is over an element carrying
 * `hoverProps`, while the keyboard focus is inside the root, while less than
 * half of the view is on screen, while the tab is hidden, while `isHeld`, when
 * paused and for reduced motion. A pick by the visitor starts that item's time
 * over, after a short hold.
 *
 * `rootProps` go on the element that holds the controls. `hoverProps` go on
 * the parts a visitor reads or points at, such as the list and the view, so a
 * pointer resting elsewhere in the root does not stop the clock. `viewRef`
 * goes on the element that shows the current item; without it the root is
 * watched, which fails on phones when the root is taller than the screen.
 */
export const useAutoAdvance = ({
  count,
  isHeld = false,
}: {
  count: number
  /** Stops the clock without pausing, for a state in which nothing should move. */
  isHeld?: boolean
}) => {
  const rootRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const pausedRef = useRef(false)
  const heldRef = useRef(isHeld)
  const hoverRef = useRef(false)
  const focusRef = useRef(false)
  const takenUntilRef = useRef(0)
  const waitedRef = useRef(0)

  useEffect(() => {
    heldRef.current = isHeld
  }, [isHeld])

  useEffect(() => {
    const root = rootRef.current

    if (!root || window.matchMedia(REDUCED_MOTION).matches) return

    let isVisible = false
    let last = performance.now()
    let frame = 0

    const tick = (now: number) => {
      const elapsed = Math.min(now - last, MAX_FRAME_MS)

      last = now

      const isWaiting =
        pausedRef.current ||
        heldRef.current ||
        hoverRef.current ||
        focusRef.current ||
        !isVisible ||
        document.hidden ||
        now < takenUntilRef.current

      if (!isWaiting) {
        waitedRef.current += elapsed

        if (waitedRef.current >= AUTO_STEP_MS) {
          waitedRef.current = 0
          setIndex((value) => (value + 1) % count)
        }
      }

      frame = requestAnimationFrame(tick)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Several notices can arrive at once; only the newest is current.
        isVisible = entries.at(-1)?.isIntersecting ?? false
      },
      { threshold: 0.5 },
    )

    observer.observe(viewRef.current ?? root)
    frame = requestAnimationFrame(tick)

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [count])

  return {
    index,
    isPaused,
    /** The visitor picks an item: its time starts over after a short hold. */
    pick: (next: number) => {
      waitedRef.current = 0
      takenUntilRef.current = performance.now() + RESUME_MS
      setIndex(next)
    },
    rootProps: {
      onBlurCapture: () => {
        focusRef.current = false
      },
      onFocusCapture: (event: React.FocusEvent) => {
        // A click focuses its button too; only keyboard focus holds the clock.
        focusRef.current = event.target.matches(':focus-visible')
      },
      ref: rootRef,
    },
    hoverProps: {
      onPointerEnter: (event: React.PointerEvent) => {
        // A finger has no hover; a tap must not leave the clock stopped.
        hoverRef.current = event.pointerType === 'mouse'
      },
      onPointerLeave: () => {
        hoverRef.current = false
      },
    },
    viewRef,
    togglePause: () => {
      pausedRef.current = !pausedRef.current
      setIsPaused(pausedRef.current)
    },
  }
}
