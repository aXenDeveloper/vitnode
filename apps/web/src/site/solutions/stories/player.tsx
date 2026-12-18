import { Link } from '@tanstack/react-router'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { ArrowUpRightIcon } from '@vitnode/core/icons/arrow-up-right'
import { ArrowsOutIcon } from '@vitnode/core/icons/arrows-out'
import { PauseIcon } from '@vitnode/core/icons/pause'
import { PlayIcon } from '@vitnode/core/icons/play'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import { VideoDialog } from '@/site/marketing/video-dialog'

import type { Tour } from './tours'

// A reel plays while it crosses the middle of the screen, so only one runs.
const PLAY_BAND = '-30% 0px -30% 0px'

export const Guide = ({ tour }: { tour: Tour }) => {
  const t = useTranslations('site.solutions')
  return (
    <Link
      className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold underline-offset-4 hover:underline"
      params={{ slug: tour.slug }}
      to="/solutions/$slug"
    >
      {t('player.guide', { name: t(`names.${tour.slug}`) })}{' '}
      <ArrowUpRightIcon aria-hidden className="size-4" />
    </Link>
  )
}

const STEPS = [0, 1, 2] as const

export const Player = ({ tour }: { tour: Tour }) => {
  const t = useTranslations('site.solutions')
  const name = t(`names.${tour.slug}`)
  const video = useRef<HTMLVideoElement>(null)
  // The visitor paused it (or prefers reduced motion): scrolling back must
  // not start it again.
  const held = useRef(false)
  const description = useId()
  const [playing, setPlaying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    held.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }, [])

  useEffect(() => {
    const node = video.current
    if (!node || expanded) return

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
  }, [expanded])

  return (
    <figure className="sx-player">
      <video
        aria-describedby={description}
        aria-label={t('player.walkthrough', { name })}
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
          <strong>{t('player.unavailable')}</strong>
          <img alt={name} src={tour.poster} />
        </div>
      ) : (
        <>
          <button
            aria-haspopup="dialog"
            aria-label={t('player.enlarge_walkthrough', { name })}
            className="sx-expand absolute inset-0 flex cursor-zoom-in items-end p-3"
            onClick={() => setExpanded(true)}
            type="button"
          >
            <span className="grid size-11 place-items-center rounded-full bg-black/70 text-white">
              <ArrowsOutIcon aria-hidden className="size-4" />
            </span>
          </button>
          <ActionSwapButton
            className="sx-toggle"
            items={[
              {
                ariaLabel: t('player.play_walkthrough', { name }),
                icon: <PlayIcon aria-hidden />,
                id: 'play',
                label: t('player.play'),
              },
              {
                ariaLabel: t('player.pause_walkthrough', { name }),
                icon: <PauseIcon aria-hidden />,
                id: 'pause',
                label: t('player.pause'),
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
        </>
      )}
      {expanded && (
        <VideoDialog
          closeLabel={t('player.close_walkthrough')}
          onDismiss={() => setExpanded(false)}
          preview={video}
          title={name}
        >
          <video
            aria-label={t('player.walkthrough', { name })}
            autoPlay
            controls
            height={800}
            muted
            playsInline
            poster={tour.poster}
            src={tour.video}
            width={1280}
          />
        </VideoDialog>
      )}
      <figcaption className="sr-only" id={description}>
        {STEPS.map((step) => t(`tours.${tour.slug}.steps.${step}`)).join('. ')}.
      </figcaption>
    </figure>
  )
}
