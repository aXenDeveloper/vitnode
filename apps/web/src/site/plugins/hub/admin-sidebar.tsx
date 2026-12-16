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

/** The built-in sections, as the real sidebar lists them; named by `site.plugins.hub.sidebar.<key>`. */
export const CORE_ITEMS = [
  { Icon: LayoutDashboard, key: 'dashboard' },
  { Icon: Server, key: 'system' },
  { Icon: Users, key: 'users' },
  { Icon: ShieldCheck, key: 'staff' },
  { Icon: Flag, key: 'moderation' },
  { Icon: Sparkles, key: 'ai' },
] as const

const SIDEBAR_ROW =
  'text-sidebar-foreground flex h-8 items-center gap-2 rounded-md px-2 text-sm'

/** The row of the screen that is open. */
const SIDEBAR_ROW_ACTIVE =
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
  Icon,
  isActive = false,
  label,
}: {
  Icon: LucideIcon
  isActive?: boolean
  label: string
}) => (
  <li className={cn(SIDEBAR_ROW, isActive && SIDEBAR_ROW_ACTIVE)}>
    <Icon aria-hidden className="size-4 shrink-0" />
    <span className="truncate">{label}</span>
  </li>
)

/** A browser window's top bar with an address in it. */
export const WindowBar = ({ children }: { children: React.ReactNode }) => (
  <div className="bg-muted/70 flex h-10 shrink-0 items-center gap-3 border-b px-4">
    <WindowDots />
    <span className="bg-background text-muted-foreground min-w-0 truncate rounded-md px-2.5 py-0.5 font-mono text-xs">
      {children}
    </span>
  </div>
)
