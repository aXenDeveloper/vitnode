import { useEffect, useRef, useState } from 'react'

/**
 * Tells when the pointer is within `radius` pixels of an element. Touch has no
 * pointer to come near, so there it stays `false`.
 */
export const useNear = <T extends HTMLElement>(radius = 200) => {
  const ref = useRef<T>(null)
  const [isNear, setIsNear] = useState(false)

  useEffect(() => {
    const element = ref.current

    if (
      !element ||
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      return
    }

    let frame = 0

    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = element.getBoundingClientRect()
        const dx = Math.max(
          box.left - event.clientX,
          0,
          event.clientX - box.right,
        )
        const dy = Math.max(
          box.top - event.clientY,
          0,
          event.clientY - box.bottom,
        )

        setIsNear(Math.hypot(dx, dy) < radius)
      })
    }

    window.addEventListener('pointermove', onMove, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [radius])

  return { isNear, ref }
}
