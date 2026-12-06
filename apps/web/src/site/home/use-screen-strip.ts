import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import {
  AUTO_STEP_MS,
  MAX_FRAME_MS,
  REDUCED_MOTION,
  RESUME_MS,
} from '@/site/home/use-auto-advance'

/** The strip is rendered this many times so it can run without an end. */
export const STRIP_COPIES = 3

const IDLE_MS = 160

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
 * end. It waits while the pointer is over it, while it is off screen, when
 * paused and for reduced motion. Any touch, wheel, key or control hands the
 * strip to the visitor, and it moves on again a few seconds after they stop.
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
  const takenUntilRef = useRef(0)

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
      let smallest = Number.POSITIVE_INFINITY

      for (const [index, item] of slidesOf(track).entries()) {
        const distance = Math.abs(offCentre(track, item))

        if (distance < smallest) {
          smallest = distance
          front = index
        }
      }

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
      if (isSettled) wrap()

      const isWaiting =
        isReduced ||
        pausedRef.current ||
        hoverRef.current ||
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
      onKeyDown: take,
      onPointerDown: take,
      onPointerEnter: () => {
        hoverRef.current = true
      },
      onPointerLeave: () => {
        hoverRef.current = false
      },
      onTouchStart: take,
      onWheel: take,
      ref: trackRef,
    },
  }
}
