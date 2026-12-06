import type { LucideIcon } from 'lucide-react'

import { Button } from '@vitnode/core/components/ui/button'
import {
  TooltipGroup,
  TooltipWithContent,
} from '@vitnode/core/components/ui/tooltip'
import { cn } from 'cn'
import {
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MessageSquareText,
  MessagesSquare,
  Pause,
  PenLine,
  Play,
  ShoppingBag,
  UserRound,
} from 'lucide-react'
import { useTranslations } from 'use-intl'

import type { Screen } from '@/site/marketing/screens'

import { STRIP_COPIES, useScreenStrip } from '@/site/home/use-screen-strip'
import { ScreenShot, WindowDots } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

type ShotKey = 'admin' | 'blog' | 'forum' | 'profile' | 'shop' | 'topic'

interface Shot {
  Icon: LucideIcon
  key: ShotKey
  screen: Screen
}

const SHOTS: readonly Shot[] = [
  { Icon: MessagesSquare, key: 'forum', screen: SCREENS.forumFeed },
  { Icon: MessageSquareText, key: 'topic', screen: SCREENS.forumTopic },
  { Icon: PenLine, key: 'blog', screen: SCREENS.blogIndex },
  { Icon: ShoppingBag, key: 'shop', screen: SCREENS.shop },
  { Icon: UserRound, key: 'profile', screen: SCREENS.profile },
  { Icon: LayoutDashboard, key: 'admin', screen: SCREENS.adminArticles },
]

/** The strip opens on its first screen; the last one stands to its left. */
const START = 0

const SLIDES = Array.from({ length: STRIP_COPIES }, (_, copy) =>
  SHOTS.map((shot, index) => ({
    id: `${copy}-${shot.key}`,
    index: copy * SHOTS.length + index,
    // Only the middle copy is read out; the others exist to make the loop.
    isRepeat: copy !== 1,
    shot,
  })),
).flat()

const ShotWindow = ({ label, shot }: { label: string; shot: Shot }) => (
  <span className="bg-card block overflow-hidden rounded-2xl border shadow-xl">
    <span className="bg-muted/70 flex h-10 items-center gap-3 border-b px-4">
      <WindowDots className="max-sm:hidden" />
      <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
        <shot.Icon aria-hidden className="text-primary size-4" />
        {label}
      </span>
      <span className="bg-background text-muted-foreground hidden min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs sm:block">
        {shot.screen.url}
      </span>
    </span>
    <ScreenShot screen={shot.screen} />
  </span>
)

export const GallerySection = () => {
  const t = useTranslations('site.home.gallery')
  const { centre, goTo, isPaused, togglePause, trackProps } = useScreenStrip({
    count: SHOTS.length,
    start: START,
  })
  const current = centre % SHOTS.length
  const shot = SHOTS[current]

  return (
    <section
      aria-labelledby="build-title"
      className="mk-section-anchor flex flex-col gap-8 py-16 sm:py-24"
      id="build"
    >
      <div className="container mx-auto flex flex-col gap-8 px-4 sm:px-6 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-2xl flex-col gap-4">
          <h2
            className="text-muted-foreground font-mono text-xs font-medium tracking-wider uppercase"
            id="build-title"
          >
            {t('eyebrow')}
          </h2>
          <div
            className="mk-scene-in flex min-h-32 flex-col gap-3 sm:min-h-36"
            key={shot.key}
          >
            <p className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              {t(`shots.${shot.key}.title`)}
            </p>
            <p className="text-muted-foreground font-book text-lg leading-relaxed text-pretty">
              {t(`shots.${shot.key}.line`)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          <TooltipGroup>
            <TooltipWithContent text={isPaused ? t('play') : t('pause')}>
              <Button
                aria-label={isPaused ? t('play') : t('pause')}
                className="motion-reduce:hidden"
                onClick={togglePause}
                size="icon-lg"
                variant="outline"
              >
                {isPaused ? <Play aria-hidden /> : <Pause aria-hidden />}
              </Button>
            </TooltipWithContent>
            <TooltipWithContent text={t('previous')}>
              <Button
                aria-label={t('previous')}
                onClick={() => {
                  goTo(centre - 1)
                }}
                size="icon-lg"
                variant="outline"
              >
                <ChevronLeft aria-hidden />
              </Button>
            </TooltipWithContent>
            <TooltipWithContent text={t('next')}>
              <Button
                aria-label={t('next')}
                onClick={() => {
                  goTo(centre + 1)
                }}
                size="icon-lg"
                variant="outline"
              >
                <ChevronRight aria-hidden />
              </Button>
            </TooltipWithContent>
          </TooltipGroup>
        </div>
      </div>

      <ul
        aria-label={t('label')}
        className="mk-strip flex snap-x snap-mandatory overflow-x-auto py-6"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll area must be reachable by keyboard
        tabIndex={0}
        {...trackProps}
      >
        {SLIDES.map(({ id, index, isRepeat, shot: item }) => {
          const label = t(`shots.${item.key}.label`)

          return (
            <li
              aria-hidden={isRepeat}
              className={cn(
                'mk-strip-slide relative -mx-6 w-3/4 shrink-0 snap-center sm:-mx-14 lg:-mx-24 lg:w-1/2',
                index === centre ? 'z-10' : 'z-0 scale-75 opacity-40',
              )}
              data-slide
              key={id}
            >
              {index === centre ? (
                <ShotWindow label={label} shot={item} />
              ) : (
                <button
                  aria-label={t('show', { name: label })}
                  className="block w-full cursor-pointer rounded-2xl text-start"
                  onClick={() => {
                    goTo(index)
                  }}
                  // The arrows and dots reach every screen from the keyboard.
                  tabIndex={-1}
                  type="button"
                >
                  <ShotWindow label={label} shot={item} />
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <div className="container mx-auto flex justify-center px-4 sm:px-6">
        <div className="flex gap-2">
          {SHOTS.map((item, index) => {
            const isActive = index === current

            return (
              <button
                aria-current={isActive}
                aria-label={t('show', { name: t(`shots.${item.key}.label`) })}
                className="group relative flex size-3 cursor-pointer items-center justify-center before:absolute before:-inset-4"
                key={item.key}
                onClick={() => {
                  // Stay in the copy the visitor is looking at.
                  goTo(centre - current + index)
                }}
                type="button"
              >
                <span
                  className={cn(
                    'size-2 rounded-full transition-[background-color,scale] duration-200 ease-out',
                    isActive
                      ? 'bg-primary scale-125'
                      : 'bg-foreground/20 group-hover:bg-foreground/40',
                  )}
                />
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
