import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import { ArrowsOutIcon } from '@vitnode/core/icons/arrows-out'
import { PauseIcon } from '@vitnode/core/icons/pause'
import { PlayIcon } from '@vitnode/core/icons/play'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import { VideoDialog } from '@/site/marketing/video-dialog'

import type { Recording } from './chapters'

const assets = import.meta.glob<string>('./films/*.{webm,jpg}', {
  eager: true,
  import: 'default',
  query: '?url',
})

export const Film = ({ scene, label }: { label: string; scene: Recording }) => {
  const t = useTranslations('site.solutions.story.film')
  const ref = useRef<HTMLVideoElement>(null)
  const [expanded, setExpanded] = useState(false)
  const held = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const base = './films/' + scene
  const src = assets[base + '.webm']
  const poster = assets[base + '.jpg']

  useEffect(() => {
    const node = ref.current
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
        visible = (entries.at(-1)?.intersectionRatio ?? 0) >= 0.25
        sync()
      },
      { threshold: 0.25 },
    )
    observer.observe(node)
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', sync)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
      node.pause()
    }
  }, [expanded])

  return (
    <figure className="sp-film">
      <video
        aria-label={label}
        height={816}
        hidden={failed}
        loop
        muted
        onError={() => setFailed(true)}
        onPause={() => setPlaying(false)}
        onPlaying={() => setPlaying(true)}
        playsInline
        poster={poster}
        preload="none"
        ref={ref}
        src={src}
        width={1152}
      />
      {failed && <img alt={label} height={816} src={poster} width={1152} />}
      <figcaption className="flex items-center gap-2 py-2 pr-3 pl-5">
        <span className="flex-1 text-sm leading-relaxed text-pretty font-medium">
          {label}
        </span>
        {!failed && (
          <>
            <button
              aria-haspopup="dialog"
              aria-label={t('enlarge', { label })}
              className="sp-film-expand"
              onClick={() => setExpanded(true)}
              type="button"
            >
              <ArrowsOutIcon aria-hidden size={18} />
            </button>
            <button
              aria-label={t(playing ? 'pause' : 'play', { label })}
              className="sp-play"
              onClick={() => {
                const node = ref.current
                if (!node) return
                held.current = !node.paused
                if (held.current) node.pause()
                else void node.play().catch(() => undefined)
              }}
              type="button"
            >
              <ActionSwapIcon value={playing ? 'pause' : 'play'}>
                {playing ? (
                  <PauseIcon aria-hidden size={18} />
                ) : (
                  <PlayIcon aria-hidden size={18} />
                )}
              </ActionSwapIcon>
            </button>
            {expanded && (
              <VideoDialog
                closeLabel={t('close')}
                onDismiss={() => setExpanded(false)}
                preview={ref}
                title={label}
              >
                <video
                  aria-label={label}
                  autoPlay
                  controls
                  height={816}
                  muted
                  playsInline
                  poster={poster}
                  src={src}
                  width={1152}
                />
              </VideoDialog>
            )}
          </>
        )}
      </figcaption>
    </figure>
  )
}
