import { Link } from '@tanstack/react-router'
import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { ArrowDownIcon } from '@vitnode/core/icons/arrow-down'
import { ArrowRightIcon } from '@vitnode/core/icons/arrow-right'
import { CodeIcon } from '@vitnode/core/icons/code'
import { ImagesIcon } from '@vitnode/core/icons/images'
import { PauseIcon } from '@vitnode/core/icons/pause'
import { PlayIcon } from '@vitnode/core/icons/play'
import { ScalesIcon } from '@vitnode/core/icons/scales'
import { SealCheckIcon } from '@vitnode/core/icons/seal-check'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { AppPreview } from '@/site/home/illustrations/app-preview'
import { Coast } from '@/site/home/illustrations/coast'
import { tokenEstimate } from '@/site/home/token-estimate'
import {
  AUTHOR_AVATAR_URL,
  AUTHOR_HANDLE,
  AUTHOR_X_URL,
  LICENSE_URL,
  REPOSITORY_URL,
} from '@/site/marketing/links'
import { GitHubIcon } from '@/site/marketing/shared'

const HeroLinks = () => {
  const t = useTranslations('site.home.hero')
  return (
    <div className="vn-hero-links flex flex-col items-center text-sm font-medium">
      <div className="flex flex-wrap items-center justify-center gap-x-5 sm:gap-x-6">
        <a href={LICENSE_URL} rel="noopener noreferrer" target="_blank">
          <ScalesIcon aria-hidden />
          MIT
        </a>
        <a href={REPOSITORY_URL} rel="noopener noreferrer" target="_blank">
          <GitHubIcon />
          {t('steal_code')}
        </a>
        <a href="#plugins">
          <CodeIcon aria-hidden />
          {t('fewer_tokens', { percent: tokenEstimate.percent })}
          <ArrowDownIcon aria-hidden />
        </a>
      </div>
      <a
        className="vn-author"
        href={AUTHOR_X_URL}
        rel="noopener noreferrer"
        target="_blank"
      >
        <img
          alt=""
          className="size-6 rounded-full"
          height={24}
          src={AUTHOR_AVATAR_URL}
          width={24}
        />
        <span>
          {t.rich('made_by', {
            author: (chunks) => (
              <strong className="text-foreground font-semibold">
                {chunks}
              </strong>
            ),
            name: AUTHOR_HANDLE,
          })}
        </span>
        <SealCheckIcon aria-hidden className="text-primary" />
      </a>
    </div>
  )
}

export const Hero = () => {
  const t = useTranslations('site.home.hero')
  const [paused, setPaused] = useState(false)
  return (
    <section
      className="vn-hero relative isolate -mt-14 sm:-mt-16"
      data-paused={paused}
    >
      <div className="vn-opening flex min-w-0 flex-col items-center text-center">
        <h1>
          {t('title_line1')} <span className="block">{t('title_line2')}</span>
        </h1>
        <p>{t('description')}</p>
        <div className="vn-actions flex flex-wrap items-center justify-center gap-3">
          <Link
            className={cn(buttonVariants({ size: 'lg' }), 'vn-action')}
            params={{ _splat: 'dev/setup' }}
            to="/docs/$"
          >
            <ArrowRightIcon aria-hidden />
            {t('start')}
          </Link>
          <a
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              'vn-action bg-card text-card-foreground',
            )}
            href="#screens"
          >
            <ImagesIcon aria-hidden />
            {t('see_app')}
          </a>
        </div>
        <HeroLinks />
      </div>
      <div className="vn-harbor">
        <Coast />
        <button
          aria-label={paused ? t('play_background') : t('pause_background')}
          className="vn-pause absolute bg-card text-card-foreground grid size-11 cursor-pointer place-items-center rounded-full border shadow-sm motion-reduce:hidden"
          onClick={() => setPaused(!paused)}
          type="button"
        >
          <ActionSwapIcon value={paused ? 'play' : 'pause'}>
            {paused ? (
              <PlayIcon aria-hidden className="size-4" />
            ) : (
              <PauseIcon aria-hidden className="size-4" />
            )}
          </ActionSwapIcon>
        </button>
      </div>
      <AppPreview />
    </section>
  )
}
