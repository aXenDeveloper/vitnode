import { PlayIcon } from '@phosphor-icons/react/ssr'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import { More } from '@/site/home/sections/actions'
import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'
import { VideoDialog } from '@/site/marketing/video-dialog'
import { pluginEntry } from '@/site/plugins/catalog'
import { pluginPath } from '@/site/plugins/slugs'
import publishing from '@/site/solutions/stories/reels/publishing.webm'
import publishingPoster from '@/site/solutions/stories/reels/publishing.webp'
import support from '@/site/solutions/stories/reels/support.webm'
import supportPoster from '@/site/solutions/stories/reels/support.webp'

const films = {
  forum: { src: support, poster: supportPoster },
  blog: { src: publishing, poster: publishingPoster },
}
type Featured = keyof typeof films

export const PluginPoster = ({ slug }: { slug: Featured }) => {
  const t = useTranslations('site.home.shelf')
  const { name, screen: screenKey } = pluginEntry(slug)
  const screen = SCREENS[screenKey]
  const preview = useRef<HTMLVideoElement>(null)
  const { src, poster } = films[slug]
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const video = preview.current
    if (!video) return
    const pause = () => video.pause()
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) pause()
    })
    observer.observe(video)
    preference.addEventListener('change', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      observer.disconnect()
      preference.removeEventListener('change', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [])

  const link = <More href={pluginPath(slug)}>{t('explore', { name })}</More>

  return (
    <>
      <article
        className="vn-poster flex min-w-0 flex-col gap-5"
        data-plugin={slug}
        onPointerEnter={({ pointerType }) => {
          const video = preview.current
          if (
            !video ||
            open ||
            pointerType === 'touch' ||
            !window.matchMedia(
              '(hover: hover) and (prefers-reduced-motion: no-preference)',
            ).matches
          )
            return
          if (!video.src) video.src = src
          video.currentTime = 0
          // A quick pointer exit can interrupt playback before the first frame.
          void video.play().catch(() => undefined)
        }}
        onPointerLeave={() => preview.current?.pause()}
      >
        <div className="vn-poster-art">
          <div aria-hidden className="vn-poster-shot">
            <ScreenShot alt="" screen={screen} />
          </div>
          <button
            aria-haspopup="dialog"
            aria-label={t('watch', { name })}
            className="absolute inset-0 cursor-pointer touch-manipulation rounded-[inherit]"
            onClick={() => setOpen(true)}
            type="button"
          >
            <video
              aria-hidden
              height={800}
              muted
              onPause={(event) =>
                event.currentTarget.removeAttribute('data-playing')
              }
              onPlaying={(event) =>
                event.currentTarget.setAttribute('data-playing', '')
              }
              playsInline
              preload="none"
              ref={preview}
              width={1280}
            />
            <span className="vn-poster-time">
              <PlayIcon aria-hidden className="size-3.5" weight="duotone" />{' '}
              0:09
            </span>
          </button>
        </div>
        <div className="vn-poster-copy grid gap-1">
          <h3>
            <More href={pluginPath(slug)}>{name}</More>
          </h3>
          <p>{t(`plugins.${slug}.line`)}</p>
        </div>
      </article>
      {open && (
        <VideoDialog
          className="vn-poster-dialog"
          closeLabel={t('close')}
          onDismiss={() => {
            setOpen(false)
            setFailed(false)
          }}
          preview={preview}
          title={t(`plugins.${slug}.title`)}
        >
          {failed ? (
            <ScreenShot alt={t(`plugins.${slug}.alt`)} screen={screen} />
          ) : (
            <video
              aria-label={t(`plugins.${slug}.description`)}
              autoPlay
              className="w-full bg-black text-white"
              controls
              height={800}
              muted
              onError={() => setFailed(true)}
              playsInline
              poster={poster}
              src={src}
              width={1280}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
            <p role="status">
              {failed ? t('fallback') : t(`plugins.${slug}.summary`)}
            </p>
            {link}
          </div>
        </VideoDialog>
      )}
    </>
  )
}

export const PluginShelf = () => {
  const t = useTranslations('site.home.shelf')
  return (
    <section className="vn-section vn-posters" id="extensions">
      <div className="vn-wrap">
        <h2>{t('title')}</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:gap-6">
          <PluginPoster slug="forum" />
          <PluginPoster slug="blog" />
        </div>
      </div>
    </section>
  )
}
