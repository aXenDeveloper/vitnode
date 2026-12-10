// "After the command", built from the design system instead of a screenshot:
// the one deliberate exception to "real screens only" on the marketing site.
// The words and three steps stand beside an admin sidebar made of the site's
// own card, badge and button. Copying a command (or the button under the
// card) adds the blog's section to the sidebar; the button takes it away
// again. The section's place is held from the start, so nothing on the page
// moves when it arrives.
import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'
import { cn } from 'cn'
import {
  Check,
  Flag,
  LayoutDashboard,
  List,
  PackageMinus,
  PackagePlus,
  Server,
  ShieldCheck,
  Sparkles,
  SquarePen,
  Users,
} from 'lucide-react'
import { useState } from 'react'

import { WindowDots } from '@/site/marketing/screen-frame'
import { MarketingSection, SectionHeading } from '@/site/marketing/shared'

import { AddCommand } from './commands'
import { AFTER, AFTER_STEPS } from './content'
import { useHub } from './hub-context'
import { IconTile } from './icon-tile'

const CORE = [
  { Icon: LayoutDashboard, label: 'Dashboard' },
  { Icon: Server, label: 'System' },
  { Icon: Users, label: 'Users' },
  { Icon: ShieldCheck, label: 'Staff' },
  { Icon: Flag, label: 'Moderation' },
  { Icon: Sparkles, label: 'Artificial Intelligence' },
] as const

const BLOG = [
  { Icon: SquarePen, label: 'Articles' },
  { Icon: List, label: 'Categories' },
] as const

const ROW =
  'text-sidebar-foreground flex h-8 items-center gap-2 rounded-md px-2 text-sm'

/** The order of a piece of the blog's section as it arrives. */
const arrival = (index: number) =>
  ({ '--mk-hub-i': index }) as React.CSSProperties

const GroupLabel = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sidebar-foreground/60 flex h-8 items-center gap-2 px-2 text-xs font-medium">
    {children}
  </p>
)

/** The admin sidebar, with the blog's section in its reserved place. */
const Sidebar = ({ isOn }: { isOn: boolean }) => (
  <Card className="bg-sidebar w-full max-w-xs gap-0 py-0" size="sm">
    <div className="bg-muted/70 flex h-10 items-center gap-3 border-b px-4">
      <WindowDots />
      <span className="bg-background text-muted-foreground min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs">
        yourcommunity.com/admin
      </span>
    </div>

    <nav aria-label="Admin panel, as an example" className="flex flex-col p-2">
      <GroupLabel>Core</GroupLabel>
      <ul className="flex flex-col gap-0.5">
        {CORE.map(({ Icon, label }) => (
          <li className={ROW} key={label}>
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{label}</span>
          </li>
        ))}
      </ul>

      {/* Held at its full size whether or not the blog is in. */}
      <div className="mk-hub-slot mt-2 grid" data-on={isOn ? '' : undefined}>
        <p className="mk-hub-slot-empty text-muted-foreground flex items-center justify-center rounded-lg border border-dashed px-4 text-center text-xs leading-relaxed">
          A plugin’s section lands here.
        </p>
        <div aria-hidden={!isOn} className="mk-hub-slot-full flex flex-col">
          <GroupLabel>
            <span className="mk-hub-slot-item" style={arrival(0)}>
              Blog
            </span>
            <Badge className="mk-hub-slot-item" style={arrival(0)}>
              New
            </Badge>
          </GroupLabel>
          <ul className="flex flex-col gap-0.5">
            {BLOG.map(({ Icon, label }, index) => (
              <li
                className={cn(
                  ROW,
                  'mk-hub-slot-item',
                  index === 0 &&
                    'bg-background text-foreground ring-foreground/10 shadow-xs ring-1',
                )}
                key={label}
                style={arrival(index + 1)}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </nav>
  </Card>
)

/** "After the command": the command, three steps, and the sidebar they change. */
export const HubAfter = () => {
  const { copies } = useHub()
  const [isOn, setIsOn] = useState(false)
  const [seenCopies, setSeenCopies] = useState(copies)

  // A copy anywhere on the page adds the blog, the way running it would.
  if (copies !== seenCopies) {
    setSeenCopies(copies)
    setIsOn(true)
  }

  const done = [copies > 0, false, isOn]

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
        <AddCommand />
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
        <Sidebar isOn={isOn} />
        <div className="flex flex-col items-center gap-3">
          <Button
            onClick={() => {
              setIsOn((value) => !value)
            }}
            variant="outline"
          >
            {isOn ? <PackageMinus aria-hidden /> : <PackagePlus aria-hidden />}
            {isOn ? 'Remove the blog' : 'Add the blog'}
          </Button>
          <p
            aria-live="polite"
            className="text-muted-foreground min-h-12 max-w-xs text-center text-sm leading-relaxed text-pretty"
          >
            {isOn
              ? 'Articles and Categories are in the sidebar, beside the built-in screens.'
              : 'Removed, and every member is still here. Plugins come and go; accounts stay.'}
          </p>
        </div>
      </div>
    </MarketingSection>
  )
}
