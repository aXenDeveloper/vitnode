import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import type { PluginEntry } from '@/site/plugins/catalog'

import { LedgePet } from '@/site/home/illustrations/cat-moments'
import { ScreenShot, WindowDots } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'
import {
  headingMark,
  MarketingSection,
  SectionHeading,
  TextLink,
} from '@/site/marketing/shared'
import { HOME_VIEW_COUNT, PLUGINS } from '@/site/plugins/catalog'

/**
 * One plugin: what it promises, three of its real screens and the way to its
 * own page. The screens are whole browser windows fanned in a stack. Picking a
 * line on the left, or a window at the back, brings that window to the front.
 */
const PluginShowcase = ({
  isFlipped,
  plugin,
}: {
  isFlipped: boolean
  plugin: PluginEntry
}) => {
  const t = useTranslations('site.plugins')
  const views = plugin.views.slice(0, HOME_VIEW_COUNT)
  // The order of the stack, front first.
  const [stack, setStack] = useState(() => views.map(({ key }) => key))
  const front = stack[0]
  const headingId = `plugin-${plugin.slug}`
  const name = t(`items.${plugin.slug}.name`)

  const bringForward = (key: (typeof stack)[number]) => {
    setStack((order) => [key, ...order.filter((other) => other !== key)])
  }

  return (
    <article
      aria-labelledby={headingId}
      className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12"
    >
      <div
        className={cn(
          'flex min-w-0 flex-col gap-6 lg:col-span-4',
          isFlipped && 'lg:order-2',
        )}
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
              <plugin.Icon aria-hidden className="size-5" />
            </span>
            <h3
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
              id={headingId}
            >
              {name}
            </h3>
          </div>
          <p className="text-muted-foreground text-lg leading-relaxed text-pretty">
            {t(`items.${plugin.slug}.promise`)}
          </p>
        </div>

        <div
          aria-label={t('section.views', { name })}
          className="flex flex-col gap-1"
          role="group"
        >
          {views.map(({ Icon, key }) => {
            const isActive = key === front

            return (
              <button
                aria-pressed={isActive}
                className={cn(
                  'mk-plugin-note flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-2xl px-3 py-3 text-start',
                  isActive ? 'bg-muted' : 'hover:bg-muted/50',
                )}
                key={key}
                onClick={() => {
                  bringForward(key)
                }}
                type="button"
              >
                <span
                  className={cn(
                    'mk-plugin-note-icon flex size-8 shrink-0 items-center justify-center rounded-full',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col gap-1 pt-1">
                  <span className="leading-tight font-semibold text-balance">
                    {t(`items.${plugin.slug}.views.${key}.label`)}
                  </span>
                  <span className="text-muted-foreground text-sm leading-relaxed text-pretty">
                    {t(`items.${plugin.slug}.views.${key}.text`)}
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        <TextLink
          className="px-3"
          params={{ slug: plugin.slug }}
          to="/plugins/$slug"
        >
          {t(`items.${plugin.slug}.link`)}
        </TextLink>
      </div>

      <div
        className="mk-deck min-w-0 lg:col-span-8"
        data-flipped={isFlipped ? '' : undefined}
      >
        {views.map(({ key, screen }) => {
          const place = stack.indexOf(key)
          const isFront = place === 0

          return (
            <div className="mk-deck-card relative" data-place={place} key={key}>
              <div
                className={cn(
                  'bg-card overflow-hidden rounded-2xl border',
                  isFront ? 'shadow-2xl' : 'shadow-lg',
                )}
              >
                <div className="bg-muted/70 flex h-10 items-center gap-3 border-b px-4">
                  <WindowDots />
                  <span className="bg-background text-muted-foreground min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs">
                    {SCREENS[screen].url}
                  </span>
                </div>
                <div aria-hidden={!isFront}>
                  <ScreenShot screen={SCREENS[screen]} />
                </div>
              </div>
              <span aria-hidden className="mk-deck-veil rounded-2xl" />
              {/* The lines beside the stack reach every window from the keyboard. */}
              <button
                aria-label={t(`items.${plugin.slug}.views.${key}.label`)}
                className="mk-deck-pick rounded-2xl"
                onClick={() => {
                  bringForward(key)
                }}
                tabIndex={-1}
                type="button"
              />
            </div>
          )
        })}
      </div>
    </article>
  )
}

export const PluginsSection = () => {
  const t = useTranslations('site.plugins.section')

  return (
    <MarketingSection id="plugins" labelledBy="plugins-title">
      <SectionHeading
        eyebrow={t('eyebrow')}
        id="plugins-title"
        title={t.rich('title', { mark: headingMark })}
      >
        {t('description')}
      </SectionHeading>

      <div className="flex flex-col gap-20 lg:gap-28">
        {PLUGINS.map((plugin, index) => (
          <PluginShowcase
            isFlipped={index % 2 === 1}
            key={plugin.slug}
            plugin={plugin}
          />
        ))}
      </div>

      {/* Room above the block for Tabby, who lies on its top edge. */}
      <div className="pt-10">
        <div className="mk-cat-block bg-muted/60 flex flex-col gap-3 rounded-3xl p-6 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-8">
          <p className="max-w-xl leading-relaxed text-pretty">{t('own')}</p>
          <TextLink className="shrink-0" to="/plugins">
            {t('own_link')}
          </TextLink>
          <LedgePet />
        </div>
      </div>
    </MarketingSection>
  )
}
