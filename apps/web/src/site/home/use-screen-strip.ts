import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/** How long the visitor keeps an item after picking it themselves. */
const RESUME_MS = 4000

/** How long an item stays before the next one takes over by itself. */
const AUTO_STEP_MS = 3000

/** The strip is rendered this many times so it can run without an end. */
export const STRIP_COPIES = 3

const IDLE_MS = 160

/** How far a mouse moves before a press becomes a drag, in pixels. */
const DRAG_SLOP = 6

/** How far a drag must go to move on one screen, in pixels. */
const SWIPE_PX = 48

/** The longest a snap waits for the scroll after a drag to finish. */
const SNAP_BACK_MS = 800

/** Each strip owns two independent timers for settling and advancing. */
const createStripTimer = () => {
  let id: number | undefined
  const cancel = () => {
    window.clearTimeout(id)
    id = undefined
  }

  return {
    cancel,
    get pending() {
      return id !== undefined
    },
    start: (callback: () => void, delay: number) => {
      cancel()
      id = window.setTimeout(() => {
        id = undefined
        callback()
      }, delay)
    },
  }
}

const slidesOf = (track: HTMLElement) => [
  ...track.querySelectorAll<HTMLElement>('[data-slide]'),
]

/** How far a slide's middle is from the middle of the track, in pixels. */
const offCentre = (track: HTMLElement, slide: HTMLElement) => {
  const trackRect = track.getBoundingClientRect()
  const slideRect = slide.getBoundingClientRect()

  return (
    slideRect.left +
    slideRect.width / 2 -
    (trackRect.left + track.clientWidth / 2)
  )
}

/** The slide whose middle is closest to the middle of the track. */
const nearestSlide = (track: HTMLElement) => {
  let nearest = 0
  let smallest = Number.POSITIVE_INFINITY

  const middle = track.getBoundingClientRect().left + track.clientWidth / 2
  for (const [index, item] of slidesOf(track).entries()) {
    const { left, width } = item.getBoundingClientRect()
    const distance = Math.abs(left + width / 2 - middle)

    if (distance < smallest) {
      smallest = distance
      nearest = index
    }
  }

  return nearest
}

/** Turns snapping back on once the scroll a drag started has come to rest. */
const restoreSnap = (track: HTMLElement) => {
  const done = () => {
    window.clearTimeout(timer)
    track.removeEventListener('scrollend', done)
    delete track.dataset.dragging
  }
  const timer = window.setTimeout(done, SNAP_BACK_MS)

  track.addEventListener('scrollend', done, { once: true })
}

const scrollToSlide = (track: HTMLElement, index: number) => {
  const slide = slidesOf(track)[index]

  if (!slide) return

  track.scrollTo({
    behavior: window.matchMedia(REDUCED_MOTION).matches ? 'auto' : 'smooth',
    left: track.scrollLeft + offCentre(track, slide),
  })
}

/**
 * Drives the endless strip of screens on the home page. Every few seconds it
 * moves one screen on, the way the "next" arrow does, and never reaches an
 * end. It waits while the pointer is over it, while the keyboard focus is
 * inside, while it is off screen, when paused and for reduced motion. Any
 * touch, wheel, key or control hands the strip to the visitor, and it moves on
 * again a few seconds after they stop.
 *
 * A mouse can drag the strip sideways like a finger: a short drag snaps
 * back, a longer one moves one screen on or back, and the click that ends a
 * drag never opens the screen under it. Touch and trackpads scroll it
 * natively.
 *
 * The track must hold `count * STRIP_COPIES` elements marked `data-slide`, in
 * order. `centre` is the index of the slide in the middle, over all copies.
 */
export const useScreenStrip = ({
  count,
  start,
}: {
  count: number
  /** Which screen stands in the middle on load, counted from zero. */
  start: number
}) => {
  const trackRef = useRef<HTMLUListElement>(null)
  const [centre, setCentre] = useState(count + start)
  const [isPaused, setIsPaused] = useState(false)
  const pausedRef = useRef(false)
  const hoverRef = useRef(false)
  const touchingRef = useRef(false)
  const focusRef = useRef(false)
  const takenUntilRef = useRef(0)
  const scheduleRef = useRef<((settling?: boolean) => void) | null>(null)
  const dragRef = useRef<null | {
    from: number
    id: number
    isMoving: boolean
    scroll: number
    x: number
  }>(null)
  // The click that ends a drag lands on whatever is under the pointer.
  const hasDraggedRef = useRef(false)
  // Hears the release of a press anywhere on the page, see `onPointerDown`.
  const releaseRef = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      releaseRef.current?.abort()
    },
    [],
  )

  // Start on the middle copy, so there is a screen on both sides.
  useLayoutEffect(() => {
    const track = trackRef.current
    const first = track ? slidesOf(track)[count + start] : undefined

    if (!track || !first) return

    track.scrollLeft += offCentre(track, first)
  }, [count, start])

  useEffect(() => {
    const track = trackRef.current

    if (!track) return

    const motion = window.matchMedia(REDUCED_MOTION)
    let isVisible = false
    let front = count + start
    const advance = createStripTimer()
    const settle = createStripTimer()
    let needsWrap = false

    /** Names the slide closest to the middle as the one in front. */
    const readCentre = () => {
      front = nearestSlide(track)
      setCentre(front)
    }

    /** Jumps one whole copy once the middle copy has been left. */
    const wrap = () => {
      const items = slidesOf(track)
      const first = items[count]
      const next = items[count * 2]

      if (!first || !next) return

      const fromFirst = offCentre(track, first)
      const copyWidth = offCentre(track, next) - fromFirst
      const pitch = copyWidth / count
      let jump = 0

      if (fromFirst > pitch / 2) jump = copyWidth
      else if (fromFirst <= pitch / 2 - copyWidth) jump = -copyWidth

      if (jump === 0) return

      track.scrollLeft += jump
      // The same screen is in front, but under another index.
      readCentre()
    }

    // No idle frame loop. Autoplay wakes once, and only while visible.
    const schedule = () => {
      advance.cancel()
      if (
        !isVisible ||
        document.hidden ||
        dragRef.current ||
        touchingRef.current
      )
        return
      if (settle.pending) return
      if (needsWrap) {
        needsWrap = false
        wrap()
      }
      if (
        motion.matches ||
        pausedRef.current ||
        hoverRef.current ||
        focusRef.current
      )
        return

      const resumeIn = Math.max(0, takenUntilRef.current - performance.now())
      const delay = resumeIn + AUTO_STEP_MS
      advance.start(() => scrollToSlide(track, front + 1), delay)
    }

    // A long drag can rest between scroll events. Give its release time to
    // snap to the target before jumping to an equivalent copy.
    const waitForSnap = () => {
      advance.cancel()
      settle.start(() => {
        needsWrap = true
        schedule()
      }, IDLE_MS)
    }

    scheduleRef.current = (settling) => {
      if (settling) waitForSnap()
      else schedule()
    }
    const onScroll = () => {
      readCentre()
      waitForSnap()
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Several notices can arrive at once; only the newest is current.
        isVisible = (entries.at(-1)?.intersectionRatio ?? 0) >= 0.5
        schedule()
      },
      { threshold: 0.5 },
    )
    const size = new ResizeObserver(onScroll)
    size.observe(track)
    observer.observe(track)
    track.addEventListener('scroll', onScroll)
    motion.addEventListener('change', schedule)
    document.addEventListener('visibilitychange', schedule)

    return () => {
      scheduleRef.current = null
      size.disconnect()
      observer.disconnect()
      track.removeEventListener('scroll', onScroll)
      motion.removeEventListener('change', schedule)
      document.removeEventListener('visibilitychange', schedule)
      advance.cancel()
      settle.cancel()
    }
  }, [count, start])

  /** Hands the strip to the visitor: it waits before moving on by itself. */
  const take = (settling = false) => {
    takenUntilRef.current = performance.now() + RESUME_MS
    scheduleRef.current?.(settling)
  }

  const trackTouches = (event: React.TouchEvent) => {
    touchingRef.current = event.touches.length > 0
    take(!touchingRef.current)
  }

  const endDrag = (event: React.PointerEvent) => {
    const drag = dragRef.current
    const track = trackRef.current

    if (!drag || drag.id !== event.pointerId) return

    dragRef.current = null

    if (!track || !drag.isMoving) {
      take()
      return
    }

    hasDraggedRef.current = true
    // The click, if one follows, is dispatched before this runs.
    window.setTimeout(() => {
      hasDraggedRef.current = false
    }, 0)

    const distance = event.clientX - drag.x
    let target = nearestSlide(track)

    if (target === drag.from && Math.abs(distance) > SWIPE_PX) {
      target += distance < 0 ? 1 : -1
    }

    scrollToSlide(track, target)
    restoreSnap(track)
    take(true)
  }

  return {
    centre,
    goTo: (index: number) => {
      const track = trackRef.current

      if (!track) return

      take()
      scrollToSlide(track, index)
    },
    isPaused,
    togglePause: () => {
      pausedRef.current = !pausedRef.current
      setIsPaused(pausedRef.current)
      scheduleRef.current?.()
    },
    trackProps: {
      onBlurCapture: () => {
        focusRef.current = false
        scheduleRef.current?.()
      },
      onClickCapture: (event: React.MouseEvent) => {
        if (!hasDraggedRef.current) return

        hasDraggedRef.current = false
        event.preventDefault()
        event.stopPropagation()
      },
      // A screenshot would otherwise be dragged out as an image.
      onDragStart: (event: React.DragEvent) => {
        event.preventDefault()
      },
      // Only the middle screen has a button, so moving on would drop the focus.
      onFocusCapture: (event: React.FocusEvent) => {
        focusRef.current = event.target.matches(':focus-visible')
        scheduleRef.current?.()
      },
      onKeyDown: () => take(),
      onPointerCancel: endDrag,
      onPointerDown: (event: React.PointerEvent) => {
        take()

        const track = trackRef.current

        // Pointer events from the lightbox portal also bubble through the strip.
        if (!(event.target instanceof Node) || !track?.contains(event.target))
          return
        if (event.pointerType !== 'mouse' || event.button !== 0) {
          return
        }

        const id = event.pointerId

        dragRef.current = {
          from: nearestSlide(track),
          id,
          isMoving: false,
          scroll: track.scrollLeft,
          x: event.clientX,
        }
        scheduleRef.current?.()

        // The track captures the pointer only once a press becomes a drag, so
        // a press let go outside the strip before that never reaches it. Left
        // pending, it would hold autoplay forever and scroll on a bare hover.
        releaseRef.current?.abort()
        const release = new AbortController()
        const onRelease = (released: PointerEvent) => {
          if (released.pointerId !== id) return

          release.abort()

          if (dragRef.current?.id === id && !dragRef.current.isMoving) {
            dragRef.current = null
            take()
          }
        }

        releaseRef.current = release
        window.addEventListener('pointerup', onRelease, {
          signal: release.signal,
        })
        window.addEventListener('pointercancel', onRelease, {
          signal: release.signal,
        })
      },
      onPointerEnter: (event: React.PointerEvent) => {
        if (event.pointerType !== 'mouse') return
        hoverRef.current = true
        scheduleRef.current?.()
      },
      onPointerLeave: (event: React.PointerEvent) => {
        if (event.pointerType !== 'mouse') return
        hoverRef.current = false
        scheduleRef.current?.()
      },
      onPointerMove: (event: React.PointerEvent) => {
        const drag = dragRef.current
        const track = trackRef.current

        if (!drag || !track || drag.id !== event.pointerId) return

        const distance = event.clientX - drag.x

        if (!drag.isMoving) {
          if (Math.abs(distance) < DRAG_SLOP) return

          drag.isMoving = true
          track.setPointerCapture(drag.id)
          // Snapping would fight the hand; it comes back after the drag.
          track.dataset.dragging = ''
        }

        track.scrollLeft = drag.scroll - distance
      },
      onPointerUp: endDrag,
      onTouchCancel: trackTouches,
      onTouchEnd: trackTouches,
      onTouchStart: trackTouches,
      onWheel: () => take(),
      ref: trackRef,
    },
  }
}
