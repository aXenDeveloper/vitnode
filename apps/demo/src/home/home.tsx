import type { ComponentType } from 'react'

import {
  LockSimpleIcon,
  SignInIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react/ssr'
import { useLocation } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { useSessionQuery } from '@vitnode/core/tanstack/auth'
import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { HrefLink } from '@vitnode/core/tanstack/link'
import { cn } from 'cn'
import { lazy, Suspense } from 'react'
import { useLocale, useTranslations } from 'use-intl'

import { demoMessages } from './config'
import { Orbit } from './orbit'
import { VitNodeLinks, VitNodeMark } from './vitnode-links'

const Introduction = () => {
  const t = useTranslations('site.demo')
  const { data: session } = useSessionQuery()
  const user = session?.user
  return (
    <div className="mx-auto flex w-full max-w-116 flex-col gap-3 lg:gap-6">
      <VitNodeMark className="w-fit self-center lg:self-start" />
      <h1 className="text-center text-4xl font-semibold tracking-tighter text-balance lg:text-start lg:text-6xl">
        {t('title')}
      </h1>
      <p className="text-muted-foreground text-center text-base leading-relaxed text-pretty lg:text-start lg:text-lg">
        {t('intro')}
      </p>
      <div className="flex flex-col gap-3">
        <HrefLink
          href={user ? '/settings' : '/login'}
          className={cn(buttonVariants(), 'min-h-11')}
        >
          {user ? (
            <SlidersHorizontalIcon aria-hidden weight="duotone" />
          ) : (
            <SignInIcon aria-hidden />
          )}
          {user ? t('settings') : t('sign_in')}
        </HrefLink>
        {(session?.readOnly ?? (import.meta.env.DEV && !user)) && (
          <p className="text-muted-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty">
            <LockSimpleIcon
              aria-hidden
              weight="duotone"
              className="mt-1 size-4 shrink-0"
            />
            {t('limits')}
          </p>
        )}
      </div>
      <VitNodeLinks className="justify-center lg:justify-start" />
    </div>
  )
}

const examples = import.meta.glob<{
  default: ComponentType<{ pl?: boolean }>
}>('../examples/*.tsx')

const previews = new Map(
  Object.entries(examples).map(([path, load]) => {
    const Example = lazy(load)
    return [path, { en: <Example />, pl: <Example pl /> }] as const
  }),
)

export const DemoHome = () => {
  const name = useLocation({
    select: (location) =>
      new URLSearchParams(location.searchStr).get('example'),
  })
  const locale = useLocale()
  const preview = name && previews.get(`../examples/${name}.tsx`)

  return preview ? (
    <Suspense fallback={null}>
      {locale === 'pl' ? preview.pl : preview.en}
    </Suspense>
  ) : (
    <Home />
  )
}

const Home = () => (
  <RouteMessages namespaces={demoMessages}>
    <section className="mx-auto grid min-h-[calc(100dvh-3.5rem-var(--mobile-nav-offset,0px)-max(env(safe-area-inset-bottom,0px),1rem))] w-full max-w-6xl content-center items-center gap-4 px-4 py-5 sm:min-h-[calc(100dvh-5rem)] sm:px-7 lg:grid-cols-[1fr_1.25fr] lg:gap-16 lg:py-10">
      <Introduction />
      <Orbit />
    </section>
  </RouteMessages>
)
