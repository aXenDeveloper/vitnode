import { useReducedMotion } from '@vitnode/core/hooks/use-reduced-motion'
import { startTransition, useEffect, useRef, useState } from 'react'

const NEAR_VIEWPORT = '120px 0px'

/**
 * Steps through `durations` in a loop while the element is near the viewport.
 * It starts on the last step, so server renders and reduced motion show the
 * finished frame. `cycle` counts completed loops, for feeds that gain an item
 * each time round.
 */
export const useLoopStep = (durations: readonly number[], isPaused = false) => {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion(true)
  const lastStep = durations.length - 1
  const [state, setState] = useState({ cycle: 0, step: lastStep })
  const stepRef = useRef(lastStep)

  useEffect(() => {
    const node = ref.current

    if (!node || isPaused || reduced) return

    let timer: number | undefined
    let visible = false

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

    const sync = () => {
      if (!visible || document.hidden) stop()
      else if (timer === undefined) schedule()
    }

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.at(-1)?.isIntersecting ?? false
        sync()
      },
      { rootMargin: NEAR_VIEWPORT },
    )

    observer.observe(node)
    document.addEventListener('visibilitychange', sync)

    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      stop()
    }
  }, [durations, isPaused, reduced])

  return { cycle: state.cycle, step: reduced ? lastStep : state.step, ref }
}
