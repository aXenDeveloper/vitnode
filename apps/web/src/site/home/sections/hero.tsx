import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Database,
  Eye,
  Layers,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { HeroWall, HeroWallBand } from '@/site/home/illustrations/hero-wall'
import {
  CREATE_APP_COMMANDS,
  InstallCommand,
} from '@/site/marketing/install-command'
import { REPOSITORY_URL, SITE_ORIGIN } from '@/site/marketing/links'
import {
  BUTTON,
  CanaryPill,
  GitHubIcon,
  staggerStyle,
} from '@/site/marketing/shared'
import {
  PACKAGE_MANAGERS,
  usePackageManager,
} from '@/site/marketing/use-package-manager'

const INTRO_KEY = 'vitnode-hero-intro'

const INTRO_SCRIPT = `try{if(sessionStorage.getItem('${INTRO_KEY}'))document.documentElement.dataset.heroSeen=''}catch{}`

const AGENT_SETUP_PROMPT = `Create a VitNode app with create-vitnode-app@canary, read its AGENTS.md and ${SITE_ORIGIN}/llms-full.txt, and start it locally.`

type HeroStartMode = 'agent' | 'cli'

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

const HeroQuickStart = ({ onCopy }: { onCopy: () => void }) => {
  const t = useTranslations('site.home.hero')
  const [manager, setManager] = usePackageManager()
  const [mode, setMode] = useState<HeroStartMode>('cli')

  const command =
    mode === 'agent' ? AGENT_SETUP_PROMPT : CREATE_APP_COMMANDS[manager]

  return (
    <div className="bg-card/85 flex w-full max-w-xl flex-col gap-2.5 rounded-2xl border p-2.5 shadow-lg backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div
          aria-label={t('install_with')}
          className="bg-muted flex items-center gap-0.5 rounded-lg p-0.5"
          role="group"
        >
          {PACKAGE_MANAGERS.map((name) => {
            const isActive = mode === 'cli' && manager === name

            return (
              <button
                aria-pressed={isActive}
                className={cn(
                  'mk-press inline-flex h-7 cursor-pointer touch-manipulation items-center rounded-md px-2.5 font-mono text-xs font-medium transition-colors pointer-coarse:h-9',
                  isActive
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                key={name}
                onClick={() => {
                  setMode('cli')
                  setManager(name)
                }}
                type="button"
              >
                {name}
              </button>
            )
          })}
          <button
            aria-pressed={mode === 'agent'}
            className={cn(
              'mk-press inline-flex h-7 cursor-pointer touch-manipulation items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors pointer-coarse:h-9',
              mode === 'agent'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              setMode('agent')
            }}
            type="button"
          >
            <Bot aria-hidden className="size-3.5" />
            {t('agent_tab')}
          </button>
        </div>

        <span className="text-muted-foreground hidden text-xs sm:inline">
          {mode === 'agent' ? t('agent_hint') : t('cli_hint')}
        </span>
      </div>

      <InstallCommand
        className="bg-background w-full border shadow-none"
        command={command}
        copiedLabel={t('copied')}
        copyLabel={
          mode === 'agent' ? t('copy_agent_prompt') : t('copy_command')
        }
        onCopy={onCopy}
        prefix={mode === 'agent' ? '›' : '$'}
      />
    </div>
  )
}

export const HeroSection = () => {
  const t = useTranslations('site.home.hero')
  const tPet = useTranslations('site.home.pet')
  const [copies, setCopies] = useState(0)
  useIntroOnce()

  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate -mt-14 flex flex-col justify-center overflow-hidden sm:-mt-16 lg:min-h-svh"
    >
      {/* Constant script that skips the intro before paint; no user input. */}
      {/* oxlint-disable-next-line react/no-danger */}
      <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      <HeroWall />

      <div className="container mx-auto flex flex-col items-center gap-7 px-4 pt-28 pb-12 text-center sm:px-6 lg:py-32">
        {/* Live-proof pill: links straight to the forum running on this domain. */}
        <Link<RegisteredRouter, string, string>
          className="mk-hero-rise bg-card/70 group inline-flex items-center gap-1 rounded-full backdrop-blur-sm transition-transform duration-150 ease-out hover:scale-[1.02]"
          href="/forum"
          style={staggerStyle(0)}
        >
          <CanaryPill className="ring-primary/25 ring-1">
            <span>{t('live_pill')}</span>
            <ArrowRight
              aria-hidden
              className="size-3.5 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
            />
          </CanaryPill>
        </Link>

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
          className="mk-hero-rise text-muted-foreground max-w-2xl text-base leading-relaxed text-pretty sm:text-lg"
          style={staggerStyle(3)}
        >
          {t('description')}
        </p>

        <div
          className="mk-hero-rise flex w-full flex-col items-center gap-5"
          style={staggerStyle(4)}
        >
          {/* Tabby sits beside the buttons on wide screens, without pushing them off centre, and under them on phones. */}
          <div className="flex flex-col items-center gap-3 sm:relative sm:block">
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
              <Link<RegisteredRouter, string, string>
                className={cn(
                  buttonVariants({ size: 'lg', variant: 'outline' }),
                  BUTTON,
                  'mk-press mk-step bg-card',
                )}
                href="/forum"
              >
                <Eye aria-hidden />
                {t('live_demo')}
              </Link>
            </div>
            <HomePet
              burst={{ key: copies, state: 'celebrate' }}
              className="h-20 w-18 sm:absolute sm:bottom-0 sm:left-full sm:ms-4 sm:h-28 sm:w-24"
              label={tPet('label')}
              state="hello"
            />
          </div>

          <HeroQuickStart
            onCopy={() => {
              setCopies((count) => count + 1)
            }}
          />

          <ul className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium sm:text-sm">
            <li className="inline-flex items-center gap-1.5">
              <ShieldCheck aria-hidden className="text-primary size-3.5" />
              {t('proof.license')}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Layers aria-hidden className="text-primary size-3.5" />
              {t('proof.stack')}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Database aria-hidden className="text-primary size-3.5" />
              {t('proof.database')}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Check aria-hidden className="text-primary size-3.5" />
              <a
                className="group text-foreground relative inline-flex items-center gap-1 underline-offset-4 before:absolute before:-inset-y-2 before:inset-x-0 hover:underline"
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
            </li>
          </ul>
        </div>
      </div>

      <HeroWallBand />
    </section>
  )
}
