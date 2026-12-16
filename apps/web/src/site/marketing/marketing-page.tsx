import { useNavigate } from '@tanstack/react-router'
import { cn } from 'cn'
import { useEffect, useRef } from 'react'

const NEAR_VIEWPORT = '400px 0px'

export const MarketingPage = ({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) => {
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  const onSectionLink = (event: React.MouseEvent<HTMLDivElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return

    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]')
    if (!link?.hash || link.target || link.hasAttribute('download')) return
    const id = link.hash.slice(1)
    const section = document.getElementById(id)
    if (!section || !event.currentTarget.contains(section)) return

    event.preventDefault()
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
      ? 'instant'
      : 'smooth'

    // Keep keyboard navigation at the destination without a second scroll.
    if (!section.hasAttribute('tabindex')) {
      section.tabIndex = -1
      section.addEventListener(
        'blur',
        () => section.removeAttribute('tabindex'),
        {
          once: true,
        },
      )
    }
    section.focus({ preventScroll: true })

    // The router owns the hash scroll, except when the URL is already current.
    if (window.location.hash === link.hash) {
      section.scrollIntoView({ behavior, block: 'start' })
      return
    }
    void navigate({
      to: '.',
      hash: id,
      hashScrollIntoView: { behavior, block: 'start' },
      params: true,
      search: true,
    })
  }

  useEffect(() => {
    const root = ref.current

    if (!root) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.removeAttribute('data-offscreen')
          } else {
            entry.target.setAttribute('data-offscreen', '')
          }
        }
      },
      { rootMargin: NEAR_VIEWPORT },
    )

    for (const section of root.querySelectorAll('section')) {
      observer.observe(section)
    }

    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <div
      className={cn('font-book flex flex-col', className)}
      onClick={onSectionLink}
      ref={ref}
    >
      {children}
    </div>
  )
}
