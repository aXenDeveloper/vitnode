import { useEffect, useRef } from 'react'

/** Pause automatic previews outside their viewing area without losing a manual pause. */
export const useInlinePlayback = (
  expanded: boolean,
  { rootMargin, threshold = 0 }: { rootMargin?: string; threshold?: number },
) => {
  const video = useRef<HTMLVideoElement>(null)
  const held = useRef(false)

  useEffect(() => {
    const node = video.current
    if (!node || expanded) return

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false
    const sync = () => {
      if (!visible || document.hidden || held.current || motion.matches)
        node.pause()
      else void node.play().catch(() => undefined)
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries.at(-1)
        visible = !!last?.isIntersecting && last.intersectionRatio >= threshold
        sync()
      },
      { rootMargin, threshold },
    )

    observer.observe(node)
    motion.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
      node.pause()
    }
  }, [expanded, rootMargin, threshold])

  const togglePlayback = () => {
    const node = video.current
    if (!node) return
    held.current = !node.paused
    if (held.current) node.pause()
    else void node.play().catch(() => undefined)
  }

  return { video, togglePlayback }
}
