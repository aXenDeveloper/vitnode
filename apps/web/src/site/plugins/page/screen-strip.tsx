import { Button } from '@vitnode/core/components/ui/button'
import {
  TooltipGroup,
  TooltipWithContent,
} from '@vitnode/core/components/ui/tooltip'
import { cn } from 'cn'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

import { STRIP_COPIES, useScreenStrip } from '@/site/home/use-screen-strip'
import { ScreenShot, WindowDots } from '@/site/marketing/screen-frame'
import { EYEBROW } from '@/site/marketing/shared'

import type { StripShot } from './types'

const ShotWindow = ({ shot }: { shot: StripShot }) => (
  <span className="bg-card block overflow-hidden rounded-2xl border shadow-xl">
    <span className="bg-muted/70 flex h-10 items-center gap-3 border-b px-4">
      <WindowDots className="max-sm:hidden" />
      <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
        <shot.Icon aria-hidden className="text-primary size-4" />
        {shot.label}
      </span>
      <span className="bg-background text-muted-foreground hidden min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs sm:block">
        {shot.screen.url}
      </span>
    </span>
    <ScreenShot screen={shot.screen} />
  </span>
)

/**
 * Every whole screen of the plugin in the home page's strip: one in the
 * middle, the neighbours tucked in behind. It moves on by itself, waits while
 * it is handled, and follows arrows, dots, a finger, a trackpad or a dragged
 * mouse.
 */
export const ScreenStrip = ({
  eyebrow,
  name,
  shots,
}: {
  eyebrow: string
  /** The plugin's name, for the labels a screen reader hears. */
  name: string
  shots: readonly StripShot[]
}) => {
  const { centre, goTo, isPaused, togglePause, trackProps } = useScreenStrip({
    count: shots.length,
    start: 0,
  })
  const current = centre % shots.length
  const shot = shots[current] ?? shots[0]
  const slides = Array.from({ length: STRIP_COPIES }, (_, copy) =>
    shots.map((item, index) => ({
      id: `${copy}-${item.key}`,
      index: copy * shots.length + index,
      // Only the middle copy is read out; the others exist to make the loop.
      isRepeat: copy !== 1,
      item,
    })),
  ).flat()

  if (!shot) return null

  return (
    <section
      aria-labelledby="plugin-screens"
      className="mk-section-anchor flex flex-col gap-8 py-16 sm:py-24"
    >
      <div className="container mx-auto flex flex-col gap-8 px-4 sm:px-6 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-2xl flex-col gap-4">
          <h2 className={EYEBROW} id="plugin-screens">
            {eyebrow}
          </h2>
          <div
            className="mk-scene-in flex min-h-32 flex-col gap-3 sm:min-h-36"
            key={shot.key}
          >
            <p className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              {shot.title}
            </p>
            <p className="text-muted-foreground font-book text-lg leading-relaxed text-pretty">
              {shot.line}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          <TooltipGroup>
            <TooltipWithContent text={isPaused ? 'Play' : 'Pause'}>
              <Button
                aria-label={isPaused ? 'Play the screens' : 'Pause the screens'}
                className="motion-reduce:hidden"
                onClick={togglePause}
                size="icon-lg"
                variant="outline"
              >
                {isPaused ? <Play aria-hidden /> : <Pause aria-hidden />}
              </Button>
            </TooltipWithContent>
            <TooltipWithContent text="Previous screen">
              <Button
                aria-label="Previous screen"
                onClick={() => {
                  goTo(centre - 1)
                }}
                size="icon-lg"
                variant="outline"
              >
                <ChevronLeft aria-hidden />
              </Button>
            </TooltipWithContent>
            <TooltipWithContent text="Next screen">
              <Button
                aria-label="Next screen"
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
        aria-label={`Screens of the ${name} plugin`}
        className="mk-strip flex snap-x snap-mandatory overflow-x-auto py-6"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll area must be reachable by keyboard
        tabIndex={0}
        {...trackProps}
      >
        {slides.map(({ id, index, isRepeat, item }) => (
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
              <ShotWindow shot={item} />
            ) : (
              <button
                aria-label={`Show the ${item.label} screen`}
                className="block w-full cursor-pointer rounded-2xl text-start"
                onClick={() => {
                  goTo(index)
                }}
                // The arrows and dots reach every screen from the keyboard.
                tabIndex={-1}
                type="button"
              >
                <ShotWindow shot={item} />
              </button>
            )}
          </li>
        ))}
      </ul>

      <div className="container mx-auto flex justify-center px-4 sm:px-6">
        <div className="flex gap-2">
          {shots.map((item, index) => {
            const isActive = index === current

            return (
              <button
                aria-current={isActive}
                aria-label={`Show the ${item.label} screen`}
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
