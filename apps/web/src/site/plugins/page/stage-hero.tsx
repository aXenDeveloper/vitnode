import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { ArrowDownIcon } from '@vitnode/core/icons/arrow-down'
import { ArrowLeftIcon } from '@vitnode/core/icons/arrow-left'
import { EyeIcon } from '@vitnode/core/icons/eye'
import { SquaresFourIcon } from '@vitnode/core/icons/squares-four'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import type { PluginEntry } from '@/site/plugins/catalog'

import type { PluginPageContent, StageSpec } from './types'

import { PluginHero } from '../hero'
import { Collage, useLean } from './collage'
import { Layer, Segmented, Stack } from './parts'

const OVERVIEW = 'overview'

/**
 * Interactive multi-image stage inside the `/plugins`-style hero: real app UI
 * cutouts stand on a tonal pedestal, lean gently with the mouse, and come
 * forward when a pill or fragment is clicked without shifting layout.
 */
const Stage = ({ spec }: { spec: StageSpec }) => {
  const t = useTranslations('site.plugins.page.stage')
  const lean = useLean<HTMLDivElement>()
  const [active, setActive] = useState(OVERVIEW)
  const highlight = spec.highlights.find((item) => item.key === active)

  return (
    <div className="flex w-full min-w-0 flex-col items-center gap-4">
      <div className="mk-plugin-stage-shell" {...lean}>
        <Collage
          focus={highlight?.pieces}
          mode="lean"
          onPick={(id) => {
            const picked = spec.highlights.find((item) =>
              item.pieces.includes(id),
            )

            if (picked) setActive(picked.key === active ? OVERVIEW : picked.key)
          }}
          priority
          spec={spec}
        />
      </div>
      <Segmented
        className="mx-auto flex-wrap justify-center"
        label={t('label')}
        onChange={setActive}
        options={[
          { Icon: SquaresFourIcon, label: t('all'), value: OVERVIEW },
          ...spec.highlights.map((item) => ({
            Icon: item.Icon,
            label: item.label,
            value: item.key,
          })),
        ]}
        value={active}
      />
      <Stack
        as="div"
        className="text-muted-foreground max-w-2xl px-2 text-center text-sm leading-relaxed text-pretty"
      >
        <Layer shown={active === OVERVIEW}>{spec.overview}</Layer>
        {spec.highlights.map((item) => (
          <Layer key={item.key} shown={active === item.key}>
            {item.caption}
          </Layer>
        ))}
      </Stack>
    </div>
  )
}

export const StageHero = ({
  content,
  plugin,
}: {
  content: PluginPageContent
  plugin: PluginEntry
}) => {
  const t = useTranslations('site.plugins.page.stage')
  return (
    <div className="sp-opening">
      <PluginHero
        lead={content.hero.lead}
        lines={content.hero.lines}
        slug={plugin.slug}
      >
        <a className="sp-button" href="#add">
          <ArrowDownIcon aria-hidden size={18} />
          {content.hero.installLabel}
        </a>
        <Link<RegisteredRouter, string, string>
          className="sp-link"
          href={plugin.live}
        >
          <EyeIcon aria-hidden size={18} />
          {content.hero.live}
        </Link>
      </PluginHero>
      <section
        aria-label={t('preview', { name: plugin.name })}
        className="sp-story-demo sp-container mk-plugin-hero grid gap-4"
      >
        <Stage spec={content.stage} />
        <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-1">
          <Link
            className="ps-link text-muted-foreground hover:text-foreground"
            to="/plugins"
          >
            <ArrowLeftIcon aria-hidden />
            {t('all_plugins')}
          </Link>
          <a className="ps-link" href="#migrate">
            <ArrowDownIcon aria-hidden />
            {t('why')}
          </a>
        </div>
      </section>
    </div>
  )
}
