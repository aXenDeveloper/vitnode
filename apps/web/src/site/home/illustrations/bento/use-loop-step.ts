import { startTransition, useEffect, useRef, useState } from 'react'

const NEAR_VIEWPORT = '120px 0px'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/**
 * Steps through `durations` in a loop while the element is near the viewport.
 * It starts on the last step, so server renders and reduced motion show the
 * finished frame. `cycle` counts completed loops, for feeds that gain an item
 * each time round.
 */
export const useLoopStep = (durations: readonly number[], isPaused = false) => {
  const ref = useRef<HTMLDivElement>(null)
  const lastStep = durations.length - 1
  const [state, setState] = useState({ cycle: 0, step: lastStep })
  const stepRef = useRef(lastStep)

  useEffect(() => {
    const node = ref.current

    if (!node || isPaused || window.matchMedia(REDUCED_MOTION).matches) return

    let timer: number | undefined

    const stop = () => {
      window.clearTimeout(timer)
      timer = undefined
    }

    const schedule = () => {
      timer = window.setTimeout(() => {
        const next = (stepRef.current + 1) % durations.length

        stepRef.current = next
        startTransition(() => {
          setState(({ cycle }) => ({
            cycle: next === 0 ? cycle + 1 : cycle,
            step: next,
          }))
        })
        schedule()
      }, durations[stepRef.current])
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          stop()

          return
        }

        if (timer === undefined) schedule()
      },
      { rootMargin: NEAR_VIEWPORT },
    )

    observer.observe(node)

    return () => {
      observer.disconnect()
      stop()
    }
  }, [durations, isPaused])

  return { ...state, ref }
}
