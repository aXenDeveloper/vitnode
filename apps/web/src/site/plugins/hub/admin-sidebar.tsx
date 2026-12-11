// Pieces of the admin sidebar, made of the design system: "After the command"
// and the studio's admin view draw the same rows, labels and window bar.
import type { LucideIcon } from 'lucide-react'

import { cn } from 'cn'
import {
  Flag,
  LayoutDashboard,
  Server,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'

import { WindowDots } from '@/site/marketing/screen-frame'

/** The built-in sections, as the real sidebar lists them. */
export const CORE_ITEMS = [
  { Icon: LayoutDashboard, label: 'Dashboard' },
  { Icon: Server, label: 'System' },
  { Icon: Users, label: 'Users' },
  { Icon: ShieldCheck, label: 'Staff' },
  { Icon: Flag, label: 'Moderation' },
  { Icon: Sparkles, label: 'Artificial Intelligence' },
] as const

export const SIDEBAR_ROW =
  'text-sidebar-foreground flex h-8 items-center gap-2 rounded-md px-2 text-sm'

/** The row of the screen that is open. */
export const SIDEBAR_ROW_ACTIVE =
  'bg-background text-foreground ring-foreground/10 shadow-xs ring-1'

export const GroupLabel = ({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) => (
  <p
    className={cn(
      'text-sidebar-foreground/60 flex h-8 items-center gap-2 px-2 text-xs font-medium',
      className,
    )}
  >
    {children}
  </p>
)

export const SidebarItem = ({
  className,
  Icon,
  isActive = false,
  label,
  style,
}: {
  className?: string
  Icon: LucideIcon
  isActive?: boolean
  label: string
  style?: React.CSSProperties
}) => (
  <li
    className={cn(SIDEBAR_ROW, isActive && SIDEBAR_ROW_ACTIVE, className)}
    style={style}
  >
    <Icon aria-hidden className="size-4 shrink-0" />
    <span className="truncate">{label}</span>
  </li>
)

/** A browser window's top bar with an address in it. */
export const WindowBar = ({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) => (
  <div
    className={cn(
      'bg-muted/70 flex h-10 shrink-0 items-center gap-3 border-b px-4',
      className,
    )}
  >
    <WindowDots />
    <span className="bg-background text-muted-foreground min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs">
      {children}
    </span>
  </div>
)
