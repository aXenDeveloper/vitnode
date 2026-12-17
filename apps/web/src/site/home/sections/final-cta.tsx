import { Link } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowRight, Check } from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { SpacePet } from '@/site/home/illustrations/space-pet'
import {
  CREATE_APP_COMMANDS,
  InstallCommand,
} from '@/site/marketing/install-command'
import { ParallaxDust } from '@/site/marketing/parallax-dust'
import { BUTTON, headingMark } from '@/site/marketing/shared'
import {
  PACKAGE_MANAGERS,
  usePackageManager,
} from '@/site/marketing/use-package-manager'

/** Three true lines before the button, for a reader who needs a last reason. */
const POINTS = ['core', 'agents', 'license'] as const

/** The package manager the command is written for: one choice for the whole site. */
const ManagerSwitch = () => {
  const t = useTranslations('site.home.cta')
  const [manager, setManager] = usePackageManager()

  return (
    <div
      aria-label={t('package_manager')}
      className="flex h-11 w-fit items-center gap-0.5 rounded-xl bg-white/10 p-1 ring-1 ring-white/20 pointer-coarse:h-13"
      role="group"
    >
      {PACKAGE_MANAGERS.map((name) => (
        <button
          aria-pressed={name === manager}
          className={cn(
            'mk-press inline-flex h-full cursor-pointer touch-manipulation items-center rounded-lg px-3 font-mono text-sm transition-colors',
            name === manager
              ? 'bg-white text-blue-950'
              : 'text-white/70 hover:text-white',
          )}
          key={name}
          onClick={() => {
            setManager(name)
          }}
          type="button"
        >
          {name}
        </button>
      ))}
    </div>
  )
}

export const FinalCtaSection = () => {
  const t = useTranslations('site.home')
  // Kiti floats in the blue: its ship fires up when the main button is in reach, and it is delighted when the command is copied.
  const [isReady, setIsReady] = useState(false)
  const [copies, setCopies] = useState(0)
  const [manager] = usePackageManager()

  return (
    <section
      aria-labelledby="final-cta-title"
      className="mk-final-cta bg-background relative isolate mt-20 overflow-hidden"
    >
      <div
        aria-hidden
        className="mk-cta-field pointer-events-none absolute inset-0 isolate -z-10 overflow-hidden bg-blue-800"
      >
        <span className="mk-anim-cta-drift absolute -top-40 left-1/4 size-192 rounded-full bg-radial from-sky-500/80 to-transparent to-65%" />
        <span className="mk-anim-cta-drift-back absolute top-10 -right-40 size-176 rounded-full bg-radial from-blue-400 to-transparent to-65%" />
        <ParallaxDust tone="white" />
        <span className="absolute inset-0 bg-linear-to-r from-blue-950/80 via-blue-950/30 to-transparent" />
      </div>

      <div className="dark relative container mx-auto flex flex-col gap-6 pt-24 pr-[max(1rem,env(safe-area-inset-right))] pb-48 pl-[max(1rem,env(safe-area-inset-left))] sm:pt-32 sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))]">
        <h2
          className="mk-title-on-color max-w-xl text-4xl font-semibold tracking-tight text-balance text-white sm:text-5xl"
          id="final-cta-title"
        >
          {t.rich('cta.title', { mark: headingMark })}
        </h2>
        <ul className="flex max-w-xl flex-col gap-3">
          {POINTS.map((point) => (
            <li
              className="flex items-start gap-3 text-lg leading-snug text-pretty text-white/90"
              key={point}
            >
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-white/15">
                <Check aria-hidden className="size-3.5 text-white" />
              </span>
              {t(`cta.points.${point}`)}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            className={cn(
              buttonVariants({ size: 'lg' }),
              BUTTON,
              'mk-press bg-white text-blue-950 hover:bg-white/90',
            )}
            onBlur={() => {
              setIsReady(false)
            }}
            onFocus={() => {
              setIsReady(true)
            }}
            onMouseEnter={() => {
              setIsReady(true)
            }}
            onMouseLeave={() => {
              setIsReady(false)
            }}
            params={{ _splat: 'dev/setup' }}
            to="/docs/$"
          >
            <ArrowRight aria-hidden />
            {t('hero.start')}
          </Link>
          {/* The switch before the command, so a longer command never moves it. */}
          <div className="flex flex-wrap items-center gap-2">
            <ManagerSwitch />
            <InstallCommand
              className="bg-white/10 text-white ring-white/20 [&_button]:text-white/70 [&_span]:text-white/60"
              command={CREATE_APP_COMMANDS[manager]}
              copiedLabel={t('hero.copied')}
              copyLabel={t('hero.copy_command')}
              onCopy={() => {
                setCopies((count) => count + 1)
              }}
            />
          </div>
        </div>

        {/* In the flow on phones, so it never covers the text; beside the text on wide screens. */}
        <SpacePet
          burst={{ key: copies, state: 'love' }}
          className="mk-cta-pet w-56 self-end sm:w-64 lg:w-96"
          isBoosting={isReady}
        />
      </div>
    </section>
  )
}
