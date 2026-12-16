import { cn } from 'cn'

/** The raised surface every bento picture is built from. */
export const SURFACE = 'bg-card dark:bg-muted rounded-2xl border shadow-sm'

export const EASE = 'ease-[cubic-bezier(0.3,0.75,0.1,1)]'

/** A placeholder line standing in for text the picture is not about. */
export const Bar = ({ className }: { className?: string }) => (
  <span
    className={cn(
      'bg-foreground/10 block h-1.5 shrink-0 rounded-full',
      className,
    )}
  />
)

export const SceneAvatar = ({
  className,
  initial,
}: {
  className: string
  initial: string
}) => (
  <span
    className={cn(
      'flex shrink-0 items-center justify-center rounded-full font-semibold',
      className,
    )}
  >
    {initial}
  </span>
)

/** One of several values stacked in the same grid cell; only the shown one is visible. */
export const Variant = ({
  children,
  className,
  shown,
}: {
  children: React.ReactNode
  className?: string
  shown: boolean
}) => (
  <span
    aria-hidden={!shown}
    className={cn(
      'col-start-1 row-start-1 transition-opacity',
      EASE,
      shown ? 'opacity-100 duration-200' : 'opacity-0 duration-150',
      className,
    )}
    inert={!shown}
  >
    {children}
  </span>
)
