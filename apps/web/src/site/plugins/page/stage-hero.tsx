import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowDown, ArrowLeft, Eye, LayoutGrid } from 'lucide-react'
import { useState } from 'react'

import type { PluginEntry } from '@/site/plugins/catalog'

import type { PluginPageContent, StageSpec } from './types'

import { Collage, useLean } from './collage'
import { Layer, Segmented, Stack } from './parts'

const OVERVIEW = 'overview'

/**
 * Interactive multi-image stage inside the `/plugins`-style hero: real app UI
 * cutouts stand on a tonal pedestal, lean gently with the mouse, and come
 * forward when a pill or fragment is clicked without shifting layout.
 */
const Stage = ({ spec }: { spec: StageSpec }) => {
  const lean = useLean<HTMLDivElement>()
  const [active, setActive] = useState(OVERVIEW)
  const highlight = spec.highlights.find((item) => item.key === active)

  return (
    <div className="mk-plugin-stage-in flex w-full min-w-0 flex-col items-center gap-4">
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
        label="Plugin screenshots"
        onChange={setActive}
        options={[
          { Icon: LayoutGrid, label: 'All', value: OVERVIEW },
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

/**
 * Hero styled directly after `/plugins` (`ps-intro`, fanned 7-tile 3D `.ps-dock`,
 * `.ps-copy` tight display H1 with muted second line, and `.ps-action` pill CTAs),
 * while keeping the real overlapping UI screenshot cutouts right in the hero.
 */
export const StageHero = ({
  content,
  plugin,
}: {
  content: PluginPageContent
  plugin: PluginEntry
}) => {
  const [first, second] = content.hero.lines
  const dockTiles = [
    ...content.hero.dock.slice(0, 3),
    { Icon: plugin.Icon, key: plugin.slug, tone: `ps-${plugin.slug}` },
    ...content.hero.dock.slice(3),
  ]

  return (
    <section
      aria-labelledby="plugin-title"
      className="ps-intro mk-plugin-hero"
      id="hero"
    >
      <div className="ps-wrap ps-center">
        <div aria-hidden className="ps-dock">
          {dockTiles.map(({ Icon, key, tone }, index) => (
            <span
              className={cn(
                tone,
                key === plugin.slug && 'mk-plugin-dock-featured',
              )}
              key={key}
              style={{ animationDelay: `${Math.abs(3 - index) * 55}ms` }}
            >
              <Icon />
            </span>
          ))}
        </div>

        <div className="ps-copy">
          <h1 id="plugin-title">
            {first} <span className="block">{second}</span>
          </h1>
          <p>{content.hero.lead}</p>
          <div className="flex flex-wrap gap-3">
            <a
              className={cn(buttonVariants({ size: 'lg' }), 'ps-action')}
              href="#add"
            >
              <ArrowDown aria-hidden />
              {content.hero.installLabel}
            </a>
            <Link<RegisteredRouter, string, string>
              className={cn(
                buttonVariants({ size: 'lg', variant: 'outline' }),
                'ps-action bg-card',
              )}
              href={plugin.live}
            >
              <Eye aria-hidden />
              {content.hero.live}
            </Link>
          </div>
        </div>

        <Stage spec={content.stage} />
        <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-1">
          <Link
            className="ps-link text-muted-foreground hover:text-foreground"
            to="/plugins"
          >
            <ArrowLeft aria-hidden /> All plugins
          </Link>
          <a className="ps-link" href="#migrate">
            <ArrowDown aria-hidden /> Why switch to VitNode?
          </a>
        </div>
      </div>
    </section>
  )
}
