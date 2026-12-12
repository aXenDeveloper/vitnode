import { Link } from '@tanstack/react-router'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { ArrowUpRight, Pause, Play } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import type { Tour } from './tours'

// A reel plays while it crosses the middle of the screen, so only one runs.
const PLAY_BAND = '-30% 0px -30% 0px'

export const Guide = ({ tour }: { tour: Tour }) => (
  <Link
    className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold underline-offset-4 hover:underline"
    params={{ slug: tour.slug }}
    to="/solutions/$slug"
  >
    {tour.name} guide <ArrowUpRight aria-hidden className="size-4" />
  </Link>
)

export const Player = ({ tour }: { tour: Tour }) => {
  const video = useRef<HTMLVideoElement>(null)
  // The visitor paused it (or prefers reduced motion): scrolling back must
  // not start it again.
  const held = useRef(false)
  const description = useId()
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const node = video.current
    if (!node) return

    held.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const observer = new IntersectionObserver(
      (entries) => {
        // Several notices can arrive at once; only the newest is current.
        if (entries.at(-1)?.isIntersecting) {
          if (!held.current) void node.play().catch(() => undefined)
        } else {
          node.pause()
        }
      },
      { rootMargin: PLAY_BAND },
    )

    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <figure className="sx-player">
      <video
        aria-describedby={description}
        aria-label={`${tour.name} walkthrough`}
        height={800}
        loop
        muted
        onError={() => setFailed(true)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        playsInline
        poster={tour.poster}
        preload="none"
        ref={video}
        src={tour.video}
        width={1280}
      />
      {failed ? (
        <div className="sx-fallback bg-card text-card-foreground" role="status">
          <strong>Video unavailable</strong>
          <Guide tour={tour} />
        </div>
      ) : (
        <ActionSwapButton
          className="sx-toggle"
          items={[
            {
              ariaLabel: `Play ${tour.name} walkthrough`,
              icon: <Play aria-hidden className="fill-current" />,
              id: 'play',
              label: 'Play',
            },
            {
              ariaLabel: `Pause ${tour.name} walkthrough`,
              icon: <Pause aria-hidden className="fill-current" />,
              id: 'pause',
              label: 'Pause',
            },
          ]}
          onValueChange={(next) => {
            const node = video.current
            if (!node) return
            held.current = next === 'play'
            if (held.current) node.pause()
            else void node.play().catch(() => undefined)
          }}
          size="sm"
          value={playing ? 'pause' : 'play'}
          variant="ghost"
        />
      )}
      <figcaption className="sr-only" id={description}>
        {tour.steps.join('. ')}.
      </figcaption>
    </figure>
  )
}
