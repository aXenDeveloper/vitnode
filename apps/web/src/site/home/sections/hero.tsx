import { Pause, Play } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslations } from 'use-intl'

import { HeroWall, HeroWallBand } from '@/site/home/illustrations/hero-wall'

export const Hero = ({ children }: { children: ReactNode }) => {
  const t = useTranslations('site.home.hero')
  const [paused, setPaused] = useState(false)
  return (
    // The hero slides under the sticky header, except when legal notices
    // sit between them.
    <section
      className="vn-hero relative isolate -mt-14 flex min-h-svh flex-col justify-center overflow-hidden sm:-mt-16 [body:has([data-legal-banners])_&]:mt-0"
      data-enter=""
      data-paused={paused}
    >
      <HeroWall />
      <div className="vn-wrap vn-opening flex flex-col items-center text-center">
        {children}
      </div>
      <HeroWallBand />
      <button
        aria-label={paused ? t('play_background') : t('pause_background')}
        className="vn-pause bg-card text-card-foreground absolute right-4 bottom-6 grid size-11 cursor-pointer place-items-center rounded-full border motion-reduce:hidden"
        onClick={() => setPaused(!paused)}
        type="button"
      >
        {paused ? (
          <Play aria-hidden className="size-4" />
        ) : (
          <Pause aria-hidden className="size-4" />
        )}
      </button>
    </section>
  )
}
