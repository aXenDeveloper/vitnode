import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import { ArrowsOutIcon } from '@vitnode/core/icons/arrows-out'
import { CaretLeftIcon } from '@vitnode/core/icons/caret-left'
import { CaretRightIcon } from '@vitnode/core/icons/caret-right'
import { PauseIcon } from '@vitnode/core/icons/pause'
import { PlayIcon } from '@vitnode/core/icons/play'
import { cn } from 'cn'
import { useTranslations } from 'use-intl'

import { STRIP_COPIES, useScreenStrip } from '@/site/home/use-screen-strip'
import { ScreenShot, WindowDots } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

const shots = [
  'forumFeed',
  'blogIndex',
  'profile',
  'contentEditor',
  'dashboard',
] as const

const slides = Array.from({ length: STRIP_COPIES }, (_, copy) =>
  shots.map((id, offset) => ({
    id,
    index: copy * shots.length + offset,
    screen: SCREENS[id],
    repeat: copy !== 1,
  })),
).flat()

export const CoreTour = () => {
  const t = useTranslations('site.home.tour')
  const { centre, goTo, isPaused, togglePause, trackProps } = useScreenStrip({
    count: shots.length,
    start: 0,
  })
  const current = centre % shots.length
  const key = shots[current]
  return (
    <section
      aria-label={t('kicker')}
      aria-roledescription="carousel"
      className="vn-section"
      id="screens"
    >
      <div className="vn-wrap">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="vn-copy">
            <h2>{t('title')}</h2>
            <div className="text-muted-foreground grid text-lg leading-relaxed">
              {shots.map((id) => (
                <span
                  aria-hidden={id !== key}
                  className="col-start-1 row-start-1 aria-hidden:invisible"
                  key={id}
                >
                  <strong className="text-foreground font-medium">
                    {t(`shots.${id}.title`)}.
                  </strong>{' '}
                  {t(`shots.${id}.line`)}
                </span>
              ))}
            </div>
          </div>
          <div className="vn-tour-controls flex gap-2 *:grid *:place-items-center [&_svg]:size-5">
            <button
              aria-label={isPaused ? t('play') : t('pause')}
              className="motion-reduce:hidden"
              onClick={togglePause}
              type="button"
            >
              <ActionSwapIcon value={isPaused ? 'paused' : 'playing'}>
                {isPaused ? (
                  <PlayIcon aria-hidden />
                ) : (
                  <PauseIcon aria-hidden />
                )}
              </ActionSwapIcon>
            </button>
            <button
              aria-label={t('previous')}
              onClick={() => goTo(centre - 1)}
              type="button"
            >
              <CaretLeftIcon aria-hidden />
            </button>
            <button
              aria-label={t('next')}
              onClick={() => goTo(centre + 1)}
              type="button"
            >
              <CaretRightIcon aria-hidden />
            </button>
          </div>
        </div>
      </div>
      <ul
        aria-label={t('screens_label')}
        className="mk-strip flex snap-x snap-mandatory overflow-x-auto py-8"
        {...trackProps}
      >
        {slides.map(({ id, index, screen, repeat }) => (
          <li
            aria-hidden={repeat && index !== centre}
            className={cn(
              'mk-strip-slide relative -mx-6 w-4/5 shrink-0 snap-center sm:-mx-14 lg:-mx-24 lg:w-3/5',
              index === centre ? 'z-10' : 'z-0 scale-75 opacity-40',
            )}
            data-slide=""
            key={index}
            onClickCapture={
              index === centre && !isPaused ? togglePause : undefined
            }
          >
            <div className="bg-card text-card-foreground overflow-hidden rounded-2xl border shadow-xl">
              <div className="bg-muted text-muted-foreground flex h-10 items-center gap-3 border-b px-4 font-mono text-xs">
                <WindowDots />
                <span className="truncate">{screen.url}</span>
              </div>
              <ScreenShot
                alt={t(`shots.${id}.alt`)}
                screen={screen}
                zoom={index === centre}
              />
            </div>
            {index === centre ? (
              <span
                aria-hidden
                className="bg-card text-card-foreground pointer-events-none absolute right-3 bottom-3 grid size-11 place-items-center rounded-full border shadow-sm"
              >
                <ArrowsOutIcon className="size-4" />
              </span>
            ) : (
              <button
                aria-label={t('show', { title: t(`shots.${id}.title`) })}
                className="absolute inset-0 cursor-pointer"
                onClick={() => goTo(index)}
                tabIndex={-1}
                type="button"
              />
            )}
          </li>
        ))}
      </ul>
      <div
        aria-label={t('choose')}
        className="mx-auto flex max-w-full flex-wrap justify-center gap-1 px-4"
        role="group"
      >
        {shots.map((id, index) => (
          <button
            aria-pressed={key === id}
            className="text-muted-foreground hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background min-h-11 cursor-pointer rounded-full px-4 text-sm font-medium"
            key={id}
            onClick={() => goTo(centre - current + index)}
            type="button"
          >
            {t(`shots.${id}.title`)}
          </button>
        ))}
      </div>
    </section>
  )
}
