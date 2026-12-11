import type { LucideIcon } from 'lucide-react'

import { cn } from 'cn'

/** The square behind an icon: solid beside a feature, soft everywhere else. */
export const IconTile = ({
  className,
  Icon,
  tone = 'soft',
}: {
  className?: string
  Icon: LucideIcon
  tone?: 'soft' | 'solid'
}) => (
  <span
    className={cn(
      'flex size-10 shrink-0 items-center justify-center rounded-xl',
      tone === 'solid'
        ? 'bg-primary text-primary-foreground'
        : 'bg-primary/10 text-primary',
      className,
    )}
  >
    <Icon aria-hidden className="size-5" />
  </span>
)
