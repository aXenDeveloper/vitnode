import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Caps one frame's step, so a tab coming back from the background does not skip ahead. */
const MAX_FRAME_MS = 64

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

  for (const [index, item] of slidesOf(track).entries()) {
    const distance = Math.abs(offCentre(track, item))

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
  const focusRef = useRef(false)
  const takenUntilRef = useRef(0)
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

    const isReduced = window.matchMedia(REDUCED_MOTION).matches
    // The strip waits until it has been seen, so it opens on `start`.
    let isVisible = false
    let front = count + start
    let waited = 0
    let lastScroll = track.scrollLeft
    let lastMoved = performance.now()
    let last = performance.now()
    let frame = 0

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
      lastScroll = track.scrollLeft
      // The same screen is in front, but under another index.
      readCentre()
    }

    const tick = (now: number) => {
      const elapsed = Math.min(now - last, MAX_FRAME_MS)

      last = now

      if (track.scrollLeft !== lastScroll) {
        lastScroll = track.scrollLeft
        lastMoved = now
        readCentre()
      }

      const isSettled = now - lastMoved > IDLE_MS

      // Tidy up only between moves, so a jump never cuts a scroll short.
      if (isSettled && !dragRef.current) wrap()

      const isWaiting =
        isReduced ||
        dragRef.current !== null ||
        pausedRef.current ||
        hoverRef.current ||
        focusRef.current ||
        !isVisible ||
        now < takenUntilRef.current

      if (isWaiting) {
        waited = 0
      } else if (isSettled) {
        waited += elapsed

        if (waited >= AUTO_STEP_MS) {
          waited = 0
          scrollToSlide(track, front + 1)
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

    observer.observe(track)
    frame = requestAnimationFrame(tick)

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [count, start])

  /** Hands the strip to the visitor: it waits before moving on by itself. */
  const take = () => {
    takenUntilRef.current = performance.now() + RESUME_MS
  }

  const endDrag = (event: React.PointerEvent) => {
    const drag = dragRef.current
    const track = trackRef.current

    if (!drag || drag.id !== event.pointerId) return

    dragRef.current = null
    take()

    if (!track || !drag.isMoving) return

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
    },
    trackProps: {
      onBlurCapture: () => {
        focusRef.current = false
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
      },
      onKeyDown: take,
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
      onPointerEnter: () => {
        hoverRef.current = true
      },
      onPointerLeave: () => {
        hoverRef.current = false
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
      onTouchStart: take,
      onWheel: take,
      ref: trackRef,
    },
  }
}
