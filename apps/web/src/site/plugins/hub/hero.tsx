import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowDown, Bot } from 'lucide-react'
import { useEffect } from 'react'

import { BUTTON, Eyebrow, staggerStyle } from '@/site/marketing/shared'

import { HERO } from './content'

const INTRO_KEY = 'vitnode-plugins-intro'
/** Longer than the last entrance (the second plugin card), so none is cut short. */
const INTRO_MS = 2000

// Marks a visit that has already seen the entrance, before the first paint.
const INTRO_SCRIPT = `try{if(sessionStorage.getItem('${INTRO_KEY}'))document.documentElement.dataset.hubSeen=''}catch{}`

/** The entrance plays once per session, the way the home page's hero does. */
const useIntroOnce = () => {
  useEffect(() => {
    try {
      sessionStorage.setItem(INTRO_KEY, '1')
    } catch {
      return
    }

    const timer = window.setTimeout(() => {
      document.documentElement.dataset.hubSeen = ''
    }, INTRO_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [])
}

/** The headline, rising out of a mask line by line. */
const HeroTitle = () => (
  <h1
    className="max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl xl:text-6xl"
    id="hub-title"
  >
    <span className="mk-hub-line">
      <span style={staggerStyle(0)}>{HERO.title[0]}</span>
    </span>{' '}
    <span className="mk-hub-line text-primary">
      <span style={staggerStyle(1)}>{HERO.title[1]}</span>
    </span>
  </h1>
)

export const HubHero = () => {
  useIntroOnce()

  return (
    <section
      aria-labelledby="hub-title"
      className="relative isolate overflow-hidden"
    >
      {/* Constant script that skips the entrance before paint; no user input. */}
      {/* oxlint-disable-next-line react/no-danger */}
      <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      <div aria-hidden className="mk-grid absolute inset-0 -z-10" />
      <div className="container mx-auto flex flex-col items-center gap-6 px-4 pt-14 pb-4 text-center sm:px-6 sm:pt-20">
        <Eyebrow className="mk-hub-rise">{HERO.eyebrow}</Eyebrow>
        <HeroTitle />
        <p
          className="mk-hub-rise text-muted-foreground max-w-2xl text-lg leading-relaxed text-pretty"
          style={staggerStyle(2)}
        >
          {HERO.lead}
        </p>
        <div
          className="mk-hub-rise flex flex-wrap justify-center gap-3"
          style={staggerStyle(3)}
        >
          <a
            className={cn(
              buttonVariants({ size: 'lg' }),
              BUTTON,
              'mk-press mk-step',
            )}
            href="#plugins"
          >
            <ArrowDown aria-hidden />
            See official plugins
          </a>
          <a
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              BUTTON,
              'mk-press mk-step bg-card',
            )}
            href="#build"
          >
            <Bot aria-hidden />
            Build one with AI
          </a>
        </div>
      </div>
    </section>
  )
}
