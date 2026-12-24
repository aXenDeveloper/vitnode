import { useEffect, useRef } from 'react'

/** Runs a list of timed steps and clears whatever is left when the component goes away. */
export const useTimeline = () => {
  const timers = useRef<number[]>([])

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer)
    },
    [],
  )

  return (steps: readonly (readonly [number, () => void])[]) => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = steps.map(([delay, run]) => window.setTimeout(run, delay))
  }
}
