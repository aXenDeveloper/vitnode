import { ArrowsOutIcon, PauseIcon, PlayIcon } from '@phosphor-icons/react/ssr'
import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { VideoDialog } from '@/site/marketing/video-dialog'
import { useInlinePlayback } from '@/site/solutions/use-inline-playback'

import type { Recording } from './chapters'

const assets = import.meta.glob<string>('./films/*.{webm,jpg}', {
  eager: true,
  import: 'default',
  query: '?url',
})

export const Film = ({ scene, label }: { label: string; scene: Recording }) => {
  const t = useTranslations('site.solutions.story.film')
  const [expanded, setExpanded] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const base = './films/' + scene
  const src = assets[base + '.webm']
  const poster = assets[base + '.jpg']

  const { video, togglePlayback } = useInlinePlayback(expanded, {
    threshold: 0.25,
  })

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
        ref={video}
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
              <ArrowsOutIcon aria-hidden size={18} weight="duotone" />
            </button>
            <button
              aria-label={t(playing ? 'pause' : 'play', { label })}
              className="sp-play"
              onClick={togglePlayback}
              type="button"
            >
              <ActionSwapIcon value={playing ? 'pause' : 'play'}>
                {playing ? (
                  <PauseIcon aria-hidden size={18} weight="duotone" />
                ) : (
                  <PlayIcon aria-hidden size={18} weight="duotone" />
                )}
              </ActionSwapIcon>
            </button>
            {expanded && (
              <VideoDialog
                closeLabel={t('close')}
                onDismiss={() => setExpanded(false)}
                preview={video}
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
