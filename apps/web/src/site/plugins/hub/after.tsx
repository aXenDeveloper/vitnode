// "After the command", built from the design system instead of a screenshot:
// an admin sidebar made of the site's own card, badge and button. Two toggles
// add the blog and the forum to it, the command beside it follows them, and
// copying the command adds what it installs. The sidebar holds room for both
// sections from the start, so nothing on the page moves when they arrive.
import { Badge } from '@vitnode/core/components/ui/badge'
import { Card } from '@vitnode/core/components/ui/card'
import { cn } from 'cn'
import {
  Check,
  List,
  MessagesSquare,
  PackageCheck,
  PackagePlus,
  SquarePen,
} from 'lucide-react'
import { useState } from 'react'

import {
  MarketingSection,
  SectionHeading,
  TextLink,
} from '@/site/marketing/shared'

import type { OfficialPlugin } from './content'

import { CORE_ITEMS, GroupLabel, SidebarItem, WindowBar } from './admin-sidebar'
import { AddCommand, ManagerSwitch } from './commands'
import { AFTER, AFTER_STEPS } from './content'
import { IconTile } from './icon-tile'

/** The order of a piece of a section as it arrives. */
const arrival = (index: number) =>
  ({ '--mk-hub-i': index }) as React.CSSProperties

/** A plugin's section of the sidebar, in its reserved place. */
const PluginSection = ({
  className,
  isOn,
  items,
  name,
}: {
  className?: string
  isOn: boolean
  items: readonly { Icon: typeof List; label: string }[]
  name: string
}) => (
  <div
    aria-hidden={!isOn}
    className={cn('mk-hub-slot-section flex flex-col', className)}
    data-on={isOn ? '' : undefined}
  >
    <GroupLabel>
      <span className="mk-hub-slot-item" style={arrival(0)}>
        {name}
      </span>
      <Badge className="mk-hub-slot-item" style={arrival(0)}>
        New
      </Badge>
    </GroupLabel>
    <ul className="flex flex-col gap-0.5">
      {items.map(({ Icon, label }, index) => (
        <SidebarItem
          className="mk-hub-slot-item"
          Icon={Icon}
          isActive={index === 0}
          key={label}
          label={label}
          style={arrival(index + 1)}
        />
      ))}
    </ul>
  </div>
)

const BLOG_ITEMS = [
  { Icon: SquarePen, label: 'Articles' },
  { Icon: List, label: 'Categories' },
] as const

const FORUM_ITEMS = [{ Icon: MessagesSquare, label: 'Forums' }] as const

/**
 * The admin sidebar. The blog's section sits first and the forum's under it;
 * with the blog out, the forum's slides up into its place.
 */
const Sidebar = ({ blog, forum }: { blog: boolean; forum: boolean }) => (
  <Card className="bg-sidebar w-full max-w-xs gap-0 py-0" size="sm">
    <WindowBar>yourcommunity.com/admin</WindowBar>

    <nav aria-label="Admin panel, as an example" className="flex flex-col p-2">
      <GroupLabel>Core</GroupLabel>
      <ul className="flex flex-col gap-0.5">
        {CORE_ITEMS.map(({ Icon, label }) => (
          <SidebarItem Icon={Icon} key={label} label={label} />
        ))}
      </ul>

      <div
        className="mk-hub-slot mt-2 grid"
        data-blog={blog ? '' : undefined}
        data-empty={blog || forum ? undefined : ''}
      >
        <p className="mk-hub-slot-empty text-muted-foreground flex items-center justify-center rounded-lg border border-dashed px-4 text-center text-xs leading-relaxed">
          A plugin’s section lands here.
        </p>
        <PluginSection isOn={blog} items={BLOG_ITEMS} name="Blog" />
        <PluginSection
          className="mk-hub-slot-forum"
          isOn={forum}
          items={FORUM_ITEMS}
          name="Forum"
        />
      </div>
    </nav>
  </Card>
)

const PLUGIN_TOGGLES = [
  { label: 'Blog', value: 'blog' },
  { label: 'Forum', value: 'forum' },
] as const satisfies readonly { label: string; value: OfficialPlugin }[]

/** What the sidebar says under itself, for what is in it and what was. */
const status = (blog: boolean, forum: boolean, hasBeenOn: boolean) => {
  if (blog && forum)
    return 'Both sections sit beside the built-in screens, for the same members.'
  if (blog)
    return 'Articles and Categories are in the sidebar, beside the built-in screens.'
  if (forum) return 'Forums is in the sidebar, beside the built-in screens.'

  return hasBeenOn
    ? 'Removed, and every member account, role and setting is still here.'
    : 'Press Blog or Forum, or copy the command.'
}

/** "After the command": the command, three steps, and the sidebar they change. */
export const HubAfter = () => {
  const [plugins, setPlugins] = useState<Record<OfficialPlugin, boolean>>({
    blog: false,
    forum: false,
  })
  const [hasCopied, setHasCopied] = useState(false)
  const [hasBeenOn, setHasBeenOn] = useState(false)
  const isAnyOn = plugins.blog || plugins.forum
  // The command installs what is switched on, and the blog when nothing is.
  const inCommand: OfficialPlugin[] = isAnyOn
    ? PLUGIN_TOGGLES.filter(({ value }) => plugins[value]).map(
        ({ value }) => value,
      )
    : ['blog']

  const toggle = (plugin: OfficialPlugin) => {
    setPlugins((value) => ({ ...value, [plugin]: !value[plugin] }))
    setHasBeenOn(true)
  }

  const done = [hasCopied, false, isAnyOn]

  return (
    <MarketingSection
      className="lg:grid lg:grid-cols-12 lg:items-center lg:gap-12"
      id="add"
      labelledBy="after-title"
    >
      <div className="flex min-w-0 flex-col gap-8 lg:col-span-6">
        <SectionHeading
          eyebrow={AFTER.eyebrow}
          id="after-title"
          title={AFTER.title}
        />
        <div className="flex w-full max-w-md flex-col gap-3">
          <ManagerSwitch />
          {/* Room for both packages on the longest manager, so a toggle never moves the steps. */}
          <AddCommand
            className="min-h-18 sm:min-h-14"
            onCopy={() => {
              setHasCopied(true)
              setHasBeenOn(true)
              setPlugins((value) =>
                value.blog || value.forum ? value : { ...value, blog: true },
              )
            }}
            plugins={inCommand}
          />
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-sm leading-relaxed">
            <p className="basis-full">
              This is step one. Each guide walks through the rest.
            </p>
            <TextLink
              className="text-sm"
              params={{ _splat: 'guides/blog' }}
              to="/docs/$"
            >
              Blog guide
            </TextLink>
            <TextLink
              className="text-sm"
              params={{ _splat: 'guides/forum' }}
              to="/docs/$"
            >
              Forum guide
            </TextLink>
          </div>
        </div>
        <ol className="flex flex-col gap-5">
          {AFTER_STEPS.map(({ Icon, text, title }, index) => {
            const isDone = done[index] ?? false

            return (
              <li className="flex items-start gap-4" key={title}>
                <span
                  className="mk-hub-step relative size-10 shrink-0"
                  data-done={isDone ? '' : undefined}
                >
                  <IconTile
                    className="mk-hub-step-todo absolute inset-0"
                    Icon={Icon}
                  />
                  <IconTile
                    className="mk-hub-step-done absolute inset-0"
                    Icon={Check}
                    tone="solid"
                  />
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="font-semibold">
                    {title}
                    <span className="sr-only">{isDone ? ' (done)' : ''}</span>
                  </h3>
                  <p className="text-muted-foreground leading-relaxed text-pretty">
                    {text}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="mk-hub-mat bg-muted/40 flex min-w-0 flex-col items-center gap-6 rounded-3xl border p-6 sm:p-10 lg:col-span-6">
        <div
          aria-label="Plugins in this example"
          className="flex flex-wrap justify-center gap-2"
          role="group"
        >
          {PLUGIN_TOGGLES.map(({ label, value }) => {
            const isOn = plugins[value]

            return (
              <button
                aria-pressed={isOn}
                className={cn(
                  'mk-hub-tab mk-press inline-flex h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-full border px-4 text-sm font-medium pointer-coarse:h-11',
                  isOn
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card text-foreground hover:bg-muted',
                )}
                key={value}
                onClick={() => {
                  toggle(value)
                }}
                type="button"
              >
                {isOn ? (
                  <PackageCheck aria-hidden className="size-4" />
                ) : (
                  <PackagePlus aria-hidden className="size-4" />
                )}
                {label}
              </button>
            )
          })}
        </div>
        <Sidebar blog={plugins.blog} forum={plugins.forum} />
        <p
          aria-live="polite"
          className="text-muted-foreground min-h-12 max-w-xs text-center text-sm leading-relaxed text-pretty"
        >
          {status(plugins.blog, plugins.forum, hasBeenOn)}
        </p>
      </div>
    </MarketingSection>
  )
}
