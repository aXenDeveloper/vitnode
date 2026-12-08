import { Link } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowRight, ArrowUpRight, BookOpen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { HeroWall, HeroWallBand } from '@/site/home/illustrations/hero-wall'
import {
  INSTALL_COMMAND,
  InstallCommand,
} from '@/site/marketing/install-command'
import { REPOSITORY_URL } from '@/site/marketing/links'
import {
  BUTTON,
  CanaryPill,
  GitHubIcon,
  staggerStyle,
} from '@/site/marketing/shared'

const INTRO_KEY = 'vitnode-hero-intro'

const INTRO_SCRIPT = `try{if(sessionStorage.getItem('${INTRO_KEY}'))document.documentElement.dataset.heroSeen=''}catch{}`

const useIntroOnce = () => {
  useEffect(() => {
    try {
      sessionStorage.setItem(INTRO_KEY, '1')
    } catch {
      return
    }

    const timer = window.setTimeout(() => {
      document.documentElement.dataset.heroSeen = ''
    }, 1500)

    return () => {
      window.clearTimeout(timer)
    }
  }, [])
}

/** How long Tabby takes over one character of the command. */
const KEY_MS = 55
/** Tabby starts typing once the hero's own entrance has finished. */
const FIRST_TYPE_MS = 1100

/**
 * Tabby types the install command. `typed` is how many characters are on
 * screen while it types, and `undefined` when the whole command stands. It
 * types once on a first visit, after the entrance, and again on request.
 * Nothing is typed for reduced motion.
 */
const useTypedCommand = () => {
  const [typed, setTyped] = useState<number | undefined>(undefined)
  const timer = useRef<number | undefined>(undefined)

  const type = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let shown = 0

    window.clearInterval(timer.current)
    setTyped(0)
    timer.current = window.setInterval(() => {
      shown += 1

      if (shown >= INSTALL_COMMAND.length) {
        window.clearInterval(timer.current)
        setTyped(undefined)

        return
      }

      setTyped(shown)
    }, KEY_MS)
  }

  useEffect(() => {
    const stopTyping = () => {
      window.clearInterval(timer.current)
    }

    // The intro script marks a visit that has already seen the hero come in.
    if (document.documentElement.dataset.heroSeen !== undefined) {
      return stopTyping
    }

    const first = window.setTimeout(type, FIRST_TYPE_MS)

    return () => {
      window.clearTimeout(first)
      stopTyping()
    }
  }, [])

  return { isTyping: typed !== undefined, type, typed }
}

export const HeroSection = () => {
  const t = useTranslations('site.home.hero')
  const tPet = useTranslations('site.home.pet')
  const [copies, setCopies] = useState(0)
  const command = useTypedCommand()
  useIntroOnce()

  return (
    // The hero slides under the sticky header, except when legal notices
    // sit between them.
    <section
      aria-labelledby="hero-title"
      className="relative isolate -mt-14 flex flex-col justify-center overflow-hidden sm:-mt-16 lg:min-h-svh [body:has([data-legal-banners])_&]:mt-0"
    >
      {/* Constant script that skips the intro before paint; no user input. */}
      {/* oxlint-disable-next-line react/no-danger */}
      <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      <HeroWall />

      <div className="container mx-auto flex flex-col items-center gap-7 px-4 pt-32 pb-12 text-center sm:px-6 lg:py-36">
        {/* A frosted base under the tint: the wall shows through, the label stays readable. */}
        <span
          className="mk-hero-rise bg-card/50 rounded-full backdrop-blur-sm"
          style={staggerStyle(0)}
        >
          <CanaryPill className="ring-warn/30 ring-1" tone="warning">
            {t('canary')}
          </CanaryPill>
        </span>

        <h1
          className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl xl:text-7xl"
          id="hero-title"
        >
          <span className="mk-hero-line">
            <span style={staggerStyle(0)}>{t('title.lead')}</span>
          </span>{' '}
          <span className="mk-hero-line text-primary">
            <span style={staggerStyle(1)}>{t('title.accent')}</span>
          </span>
        </h1>

        <p
          className="mk-hero-rise text-muted-foreground max-w-xl text-base leading-relaxed text-pretty sm:text-lg"
          style={staggerStyle(3)}
        >
          {t('description')}
        </p>

        <div
          className="mk-hero-rise flex flex-col items-center gap-4"
          style={staggerStyle(4)}
        >
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              className={cn(
                buttonVariants({ size: 'lg' }),
                BUTTON,
                'mk-press mk-step',
              )}
              params={{ _splat: 'dev/setup' }}
              to="/docs/$"
            >
              {t('start')}
              <ArrowRight aria-hidden />
            </Link>
            <Link
              className={cn(
                buttonVariants({ size: 'lg', variant: 'outline' }),
                BUTTON,
                'mk-press mk-step bg-card',
              )}
              to="/docs"
            >
              <BookOpen aria-hidden />
              {t('docs')}
            </Link>
          </div>
          {/* Beside the buttons and the command on wide screens, without pushing them off centre; under the command on phones. */}
          <div className="flex flex-col items-center gap-3 sm:relative sm:block">
            <InstallCommand
              copiedLabel={t('copied')}
              copyLabel={t('copy_command')}
              onCopy={() => {
                setCopies((count) => count + 1)
              }}
              typed={command.typed}
            />
            {/* Tabby types the command on its laptop, and cheers when it is copied. */}
            <HomePet
              burst={{ key: copies, state: 'celebrate' }}
              className="h-20 w-18 sm:absolute sm:bottom-0 sm:left-full sm:ms-4 sm:h-28 sm:w-24"
              label={tPet('type')}
              onPress={command.type}
              state={command.isTyping ? 'coding' : 'hello'}
            />
          </div>
          <a
            className="group text-foreground relative inline-flex h-9 items-center gap-1.5 text-sm font-medium underline-offset-4 before:absolute before:-inset-y-1 before:inset-x-0 hover:underline"
            href={REPOSITORY_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            <GitHubIcon className="size-3.5" />
            {t('source')}
            <ArrowUpRight
              aria-hidden
              className="size-3.5 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          </a>
          <p className="text-muted-foreground text-sm">{t('note')}</p>
        </div>
      </div>

      <HeroWallBand />
    </section>
  )
}
