import type { LucideIcon } from 'lucide-react'

import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { RouteMessages } from '@vitnode/core/tanstack/i18n'
import { cn } from 'cn'
import {
  ArrowRight,
  Bell,
  Eye,
  KeyRound,
  Languages,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useTranslations } from 'use-intl'

import { FinalCtaSection } from '@/site/home/sections/final-cta'
import { MarketingPage } from '@/site/marketing/marketing-page'
import { ScreenFrame } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'
import {
  BUTTON,
  Eyebrow,
  MarketingSection,
  SectionHeading,
  TextLink,
} from '@/site/marketing/shared'

import type { PluginEntry } from './catalog'

import { PLUGINS } from './catalog'

/** The plugin copy, plus what the shared final call to action reads. */
export const PLUGIN_PAGE_NAMESPACES = [
  'core.global',
  'site.plugins',
  'site.home.hero',
  'site.home.cta',
  'site.home.pet',
] as const

type IncludedKey =
  | 'account'
  | 'languages'
  | 'moderation'
  | 'notifications'
  | 'roles'
  | 'search'

const INCLUDED: readonly { Icon: LucideIcon; key: IncludedKey }[] = [
  { Icon: KeyRound, key: 'account' },
  { Icon: Search, key: 'search' },
  { Icon: Bell, key: 'notifications' },
  { Icon: ShieldCheck, key: 'moderation' },
  { Icon: Languages, key: 'languages' },
  { Icon: Users, key: 'roles' },
]

const PluginHero = ({ plugin }: { plugin: PluginEntry }) => {
  const t = useTranslations('site.plugins')

  return (
    <section
      aria-labelledby="plugin-title"
      className="relative overflow-hidden"
    >
      <div aria-hidden className="mk-grid absolute inset-0 -z-10" />
      <div
        aria-hidden
        className="mk-anim-drift from-primary/20 absolute top-0 left-1/2 -z-10 size-128 -translate-x-1/2 -translate-y-1/2 bg-radial from-25% to-transparent to-70%"
      />
      <div className="container mx-auto flex flex-col items-center gap-6 px-4 pt-16 pb-8 text-center sm:px-6 sm:pt-24">
        <Eyebrow className="flex items-center gap-2">
          <plugin.Icon aria-hidden className="text-primary size-4" />
          {t('page.eyebrow')} · {t(`items.${plugin.slug}.name`)}
        </Eyebrow>
        <h1
          className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
          id="plugin-title"
        >
          {t(`items.${plugin.slug}.heading`)}
        </h1>
        <p className="text-muted-foreground max-w-2xl text-base leading-relaxed text-pretty sm:text-lg">
          {t(`items.${plugin.slug}.lead`)}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            className={cn(buttonVariants({ size: 'lg' }), BUTTON, 'mk-press')}
            params={{ _splat: 'dev/setup' }}
            to="/docs/$"
          >
            {t('page.start')}
            <ArrowRight aria-hidden />
          </Link>
          <Link<RegisteredRouter, string, string>
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              BUTTON,
              'mk-press bg-card',
            )}
            href={plugin.live}
          >
            <Eye aria-hidden />
            {t('page.live')}
          </Link>
        </div>
      </div>
    </section>
  )
}

const PluginViews = ({ plugin }: { plugin: PluginEntry }) => {
  const t = useTranslations('site.plugins')
  const next = PLUGINS.find(({ slug }) => slug !== plugin.slug)

  return (
    <MarketingSection labelledBy="plugin-title">
      <div className="flex flex-col gap-16 lg:gap-24">
        {plugin.views.map(({ Icon, key, screen }, index) => (
          <article
            aria-labelledby={`view-${key}`}
            className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12"
            key={key}
          >
            <div
              className={cn(
                'flex flex-col gap-4 lg:col-span-4',
                index % 2 === 1 && 'lg:order-2',
              )}
            >
              <p className="text-primary flex items-center gap-2 text-sm font-semibold">
                <Icon aria-hidden className="size-4" />
                {t(`items.${plugin.slug}.views.${key}.label`)}
              </p>
              <h2
                className="text-3xl font-semibold tracking-tight text-balance"
                id={`view-${key}`}
              >
                {t(`items.${plugin.slug}.views.${key}.title`)}
              </h2>
              <p className="text-muted-foreground text-lg leading-relaxed text-pretty">
                {t(`items.${plugin.slug}.views.${key}.detail`)}
              </p>
            </div>
            <ScreenFrame
              className="lg:col-span-8"
              priority={index === 0}
              screen={SCREENS[screen]}
            />
          </article>
        ))}
      </div>

      {next ? (
        <TextLink
          className="self-center"
          params={{ slug: next.slug }}
          to="/plugins/$slug"
        >
          {t(`items.${next.slug}.link`)}
        </TextLink>
      ) : null}
    </MarketingSection>
  )
}

const PluginIncluded = () => {
  const t = useTranslations('site.plugins.page.included')

  return (
    <div className="bg-muted/40 border-y">
      <MarketingSection labelledBy="included-title">
        <SectionHeading
          align="center"
          eyebrow={t('eyebrow')}
          id="included-title"
          title={t('title')}
        >
          {t('description')}
        </SectionHeading>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INCLUDED.map(({ Icon, key }) => (
            <li
              className="bg-background flex flex-col gap-3 rounded-2xl border p-5"
              key={key}
            >
              <span className="bg-primary/10 text-primary flex size-9 items-center justify-center rounded-lg">
                <Icon aria-hidden className="size-4" />
              </span>
              <h3 className="font-semibold">{t(`items.${key}.title`)}</h3>
              <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                {t(`items.${key}.text`)}
              </p>
            </li>
          ))}
        </ul>
      </MarketingSection>
    </div>
  )
}

/**
 * One plugin's own page: what it is, every screen with a line on why it
 * matters, what it gets from VitNode for free, and the way to start.
 */
export const PluginPage = ({ plugin }: { plugin: PluginEntry }) => (
  <RouteMessages namespaces={PLUGIN_PAGE_NAMESPACES}>
    <MarketingPage>
      <PluginHero plugin={plugin} />
      <PluginViews plugin={plugin} />
      <PluginIncluded />
      <FinalCtaSection />
    </MarketingPage>
  </RouteMessages>
)
