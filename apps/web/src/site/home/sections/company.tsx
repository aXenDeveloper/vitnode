import { Pet } from '@vitnode/core/components/pet/pet'
import { cn } from 'cn'
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  CircleCheck,
  CodeXml,
  PenLine,
  ShieldCheck,
  Ticket,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'
import { AgentCopy, More } from '@/site/home/sections/actions'
import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'
import { PLUGINS } from '@/site/plugins/catalog'
import { pluginPath } from '@/site/plugins/slugs'

const timing = [1000, 1000, 1000, 3500] as const

const Checklist = () => {
  const t = useTranslations('site.home.company.checklist')
  const { step, ref } = useLoopStep(timing)
  return (
    <div className="vn-paper -rotate-6" ref={ref}>
      <div className="flex items-center justify-between border-b pb-3 font-semibold">
        {t('title')}
        <span className="text-muted-foreground text-sm tabular-nums">
          {step} / 3
        </span>
      </div>
      {(['accounts', 'permissions', 'search'] as const).map((id, index) => (
        <div className="flex items-center gap-2 text-sm" key={id}>
          <span
            className={cn(
              'grid size-5 place-items-center rounded-full border',
              step > index &&
                'bg-success text-success-foreground border-transparent',
            )}
          >
            {step > index && <Check aria-hidden className="vn-in size-3.5" />}
          </span>
          {t(id)}
        </div>
      ))}
    </div>
  )
}

const Team = () => {
  const t = useTranslations('site.home.company.roles')

  return (
    <div className="vn-badges grid w-fit">
      {(
        [
          [ShieldCheck, 'moderator', 'bg-emerald-500', 'searching'],
          [PenLine, 'editor', 'bg-blue-500', 'coding'],
        ] as const
      ).map(([Icon, role, tone, state]) => (
        <div
          className="vn-badge bg-card text-card-foreground col-start-1 row-start-1 w-32 overflow-hidden rounded-2xl border text-center shadow-xl"
          key={role}
        >
          <span className={cn('grid h-8 place-items-center', tone)}>
            <span className="h-1.5 w-9 rounded-full bg-white/70" />
          </span>
          <Pet className="mx-auto my-2 h-20 w-18" state={state} />
          <span className="flex items-center justify-center gap-1.5 border-t py-2 text-sm font-medium">
            <Icon aria-hidden className="size-4" />
            {t(role)}
          </span>
        </div>
      ))}
    </div>
  )
}

const Receipt = () => {
  const t = useTranslations('site.home.company.receipt')
  const locale = useLocale()
  const usd = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        currency: 'USD',
        maximumFractionDigits: 0,
        style: 'currency',
      }),
    [locale],
  )

  return (
    <div className="vn-paper rotate-6 text-sm tabular-nums">
      <div className="text-success flex items-center gap-2 font-semibold">
        <CircleCheck aria-hidden className="size-5" />
        {t('paid')}
      </div>
      <div className="flex justify-between border-y border-dashed py-3">
        <span className="flex items-center gap-1.5">
          <Ticket aria-hidden className="size-4" />
          {t('ticket')}
        </span>
        {usd.format(30)}
      </div>
      <div className="flex items-center justify-between font-semibold">
        {t('fee')}
        <span className="text-2xl">{usd.format(0)}</span>
      </div>
      <div className="vn-barcode h-6" />
    </div>
  )
}

const benefits = [
  { id: 'setup', Picture: Checklist, tone: 'vn-blue' },
  { id: 'team', Picture: Team, tone: 'vn-gold' },
  { id: 'till', Picture: Receipt, tone: 'vn-mint' },
] as const

export const Company = () => {
  const t = useTranslations('site.home.company')

  return (
    <section className="vn-section" id="company">
      <div className="vn-wrap">
        <div className="vn-copy">
          <span className="vn-kicker">{t('kicker')}</span>
          <h2>
            {t('title')} <span>{t('accent')}</span>
          </h2>
        </div>
        <div className="grid gap-8 md:grid-cols-3 md:gap-5">
          {benefits.map(({ id, Picture, tone }) => (
            <article className="flex flex-col gap-3" key={id}>
              <div
                aria-hidden
                className={cn(
                  'vn-studio grid h-64 place-items-center overflow-hidden rounded-3xl',
                  tone,
                )}
              >
                <Picture />
              </div>
              <h3>{t(`benefits.${id}.title`)}</h3>
              <p>{t(`benefits.${id}.text`)}</p>
            </article>
          ))}
        </div>
        <More href="/solutions">{t('more')}</More>
      </div>
    </section>
  )
}

const MysteryPlugin = () => {
  const t = useTranslations('site.home.shelf.mystery')
  const [pets, pet] = useState(0)
  const unlocked = pets === 3
  return (
    <article
      className="vn-mystery grid min-h-80 place-items-center rounded-3xl border-2 border-dashed p-5 text-center"
      data-unlocked={unlocked}
    >
      <div className="flex flex-col items-center gap-3">
        <div className="flex items-end justify-center gap-3">
          {unlocked && <Pet className="vn-in h-16 w-14" state="music" />}
          <HomePet
            burst={{ key: pets, state: unlocked ? 'celebrate' : 'love' }}
            className="h-24 w-21"
            label={t(unlocked ? 'send_home' : 'pet')}
            onPress={() => pet((value) => (value + 1) % 4)}
            state={unlocked ? 'celebrate' : 'building'}
          />
          {unlocked && <Pet className="vn-in h-16 w-14" state="coffee" />}
        </div>
        <div aria-live="polite" className="grid gap-2">
          <h3>{t(unlocked ? 'unlocked_title' : 'title')}</h3>
          <p>{t(`lines.${pets}`)}</p>
        </div>
        {unlocked ? (
          <AgentCopy task="Build a playful Purrmissions plugin. Let signed-in members pet Tabby three times to earn a cosmetic Cat Person badge. Never change roles or grant permissions." />
        ) : (
          <More href="/docs/dev/plugins/create">
            <CodeXml aria-hidden className="size-4" />
            {t('build')}
          </More>
        )}
      </div>
    </article>
  )
}

export const PluginShelf = () => {
  const t = useTranslations('site.home.shelf')

  return (
    <section className="vn-section" id="extensions">
      <div className="vn-wrap">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="vn-copy">
            <span className="vn-kicker">
              <BadgeCheck aria-hidden />
              {t('kicker')}
            </span>
            <h2>{t('title')}</h2>
          </div>
          <More href="/plugins">{t('browse')}</More>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLUGINS.map(({ slug, Icon, name, views }) => (
            <a
              className="vn-plugin bg-card text-card-foreground flex min-h-80 flex-col overflow-hidden rounded-3xl border"
              href={pluginPath(slug)}
              key={slug}
            >
              <div className="p-6">
                <div className="grid gap-3">
                  <h3 className="flex items-center gap-2">
                    <Icon aria-hidden className="text-primary size-5" />
                    {name}
                    <ArrowUpRight
                      aria-hidden
                      className="text-muted-foreground ml-auto size-5"
                    />
                  </h3>
                  <p>{t(`plugins.${slug}.line`)}</p>
                </div>
              </div>
              <div className="vn-plugin-shot mx-6 mt-auto overflow-hidden rounded-t-xl border border-b-0 shadow-xl">
                <ScreenShot
                  alt={t(`plugins.${slug}.alt`)}
                  screen={SCREENS[views[0].screen]}
                />
              </div>
            </a>
          ))}
          <MysteryPlugin />
        </div>
      </div>
    </section>
  )
}
