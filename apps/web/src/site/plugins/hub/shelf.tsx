import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { cn } from 'cn'
import { Eye } from 'lucide-react'
import { useState } from 'react'

import {
  MarketingSection,
  SectionHeading,
  staggerStyle,
  TextLink,
} from '@/site/marketing/shared'

import type { ShelfPlugin } from './content'

import { AiLine } from './ai'
import { SHELF, SHELF_PLUGINS } from './content'
import { HubWindow } from './hub-window'
import { IconTile } from './icon-tile'

/**
 * One plugin with its preview: a whole screen in a window on top, the switch
 * between its public pages and its admin panel, then the words.
 */
const PluginCard = ({
  order,
  plugin,
}: {
  /** Its place in the entrance, after the hero's own pieces. */
  order: number
  plugin: ShelfPlugin
}) => {
  const [active, setActive] = useState(0)
  const view = plugin.views[active] ?? plugin.views[0]
  const headingId = `plugin-${plugin.slug}`

  if (!view) return null

  return (
    <li className="mk-hub-settle flex min-w-0" style={staggerStyle(order)}>
      <article
        aria-labelledby={headingId}
        className="mk-hub-card bg-card flex min-w-0 flex-1 flex-col gap-5 rounded-3xl p-4 sm:p-5"
      >
        <HubWindow
          active={view.screen}
          className="rounded-xl shadow-none"
          priority
          screens={plugin.views.map(({ screen }) => screen)}
        />

        <div
          aria-label={`Screens of the ${plugin.name} plugin`}
          className="bg-muted flex w-fit max-w-full gap-0.5 rounded-xl p-1"
          role="group"
        >
          {plugin.views.map(({ label }, index) => (
            <button
              aria-pressed={index === active}
              className={cn(
                'mk-hub-tab h-8 cursor-pointer touch-manipulation rounded-lg px-3 text-sm font-medium whitespace-nowrap pointer-coarse:h-11',
                index === active
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              key={label}
              onClick={() => {
                setActive(index)
              }}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-1 flex-col gap-3 px-1 pb-1">
          <div className="flex items-center gap-3">
            <IconTile Icon={plugin.Icon} />
            <h3 className="text-xl font-semibold tracking-tight" id={headingId}>
              <Link
                className="underline-offset-4 hover:underline"
                params={{ slug: plugin.slug }}
                to="/plugins/$slug"
              >
                {plugin.name}
              </Link>
            </h3>
            <span className="bg-muted text-muted-foreground ms-auto rounded-full px-2.5 py-1 text-xs font-semibold">
              Official
            </span>
          </div>
          <p className="text-muted-foreground leading-relaxed text-pretty">
            {plugin.text}
          </p>
          <AiLine>{plugin.ai}</AiLine>
          <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-1">
            <TextLink
              className="text-sm"
              params={{ slug: plugin.slug }}
              to="/plugins/$slug"
            >
              {plugin.link}
            </TextLink>
            <Link<RegisteredRouter, string, string>
              className="text-muted-foreground hover:text-foreground relative inline-flex w-fit items-center gap-1.5 text-sm font-medium underline-offset-4 transition-colors hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.5"
              href={plugin.live}
            >
              <Eye aria-hidden className="size-4" />
              Live on this site
            </Link>
          </div>
        </div>
      </article>
    </li>
  )
}

/** The official plugins as large cards, each with its own preview. */
export const HubShelf = () => (
  <MarketingSection className="gap-8" id="plugins" labelledBy="shelf-title">
    <SectionHeading
      eyebrow={SHELF.eyebrow}
      id="shelf-title"
      title={SHELF.title}
    >
      {SHELF.lead}
    </SectionHeading>
    <ul className="grid gap-6 lg:grid-cols-2">
      {SHELF_PLUGINS.map((plugin, index) => (
        <PluginCard key={plugin.slug} order={index + 4} plugin={plugin} />
      ))}
    </ul>
  </MarketingSection>
)
