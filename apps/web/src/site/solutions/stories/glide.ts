// Short hops stay quick and long ones never drag.
const durationFor = (distance: number) => Math.min(1100, 450 + distance * 0.2)

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2

const INTERRUPTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

let cancelGlide: (() => void) | undefined

/**
 * Scrolls the page to `section` on an eased curve and lets its content rise
 * into place as it arrives. Any wheel, touch or key press hands the scroll
 * back to the visitor. Reduced motion jumps straight there.
 */
export const glideTo = (section: HTMLElement) => {
  cancelGlide?.()

  const from = window.scrollY
  const margin = Number.parseFloat(getComputedStyle(section).scrollMarginTop)
  const bounds = section.getBoundingClientRect()
  const max = document.documentElement.scrollHeight - window.innerHeight
  const to = Math.min(max, Math.max(0, from + bounds.top - (margin || 0)))
  const distance = Math.abs(to - from)

  section.focus({ preventScroll: true })

  if (
    distance < 2 ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    window.scrollTo({ top: to, behavior: 'instant' })
    return
  }

  const duration = durationFor(distance)

  // Only a section that is out of sight rises in: one already on screen would
  // blink if its content restarted from hidden.
  if (bounds.top >= window.innerHeight || bounds.bottom <= 0) {
    section.style.setProperty('--sx-arrive', `${duration + 250}ms`)
    section.style.setProperty('--sx-from', to > from ? '2.5rem' : '-2.5rem')
    // Off for one frame, so a section that arrived before plays again.
    section.removeAttribute('data-arrive')
    requestAnimationFrame(() => section.setAttribute('data-arrive', ''))
  }

  let frame = 0
  const start = performance.now()

  const stop = () => {
    cancelAnimationFrame(frame)
    for (const type of INTERRUPTS) window.removeEventListener(type, stop)
    cancelGlide = undefined
  }

  const tick = (now: number) => {
    const progress = Math.min(1, (now - start) / duration)
    window.scrollTo({
      top: from + (to - from) * easeInOutCubic(progress),
      behavior: 'instant',
    })
    if (progress < 1) frame = requestAnimationFrame(tick)
    else stop()
  }

  for (const type of INTERRUPTS) {
    window.addEventListener(type, stop, { passive: true })
  }
  cancelGlide = stop
  frame = requestAnimationFrame(tick)
}
