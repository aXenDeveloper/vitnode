import { cn } from 'cn'

/** The raised surface every bento picture is built from. */
export const SURFACE = 'bg-card dark:bg-muted rounded-2xl border shadow-sm'

/** Horizontal inset shared with the tile's copy, so pictures line up with it. */
export const GUTTER = 'inset-x-6 sm:inset-x-8'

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

/** A key cap, as the app draws keyboard hints. */
export const Kbd = ({ children }: { children: React.ReactNode }) => (
  <span className="bg-card dark:bg-background text-muted-foreground flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border px-1 text-xs leading-none font-medium">
    {children}
  </span>
)

/** The app's reputation pill: "+3 points". */
export const Points = ({ label, value }: { label: string; value: number }) => (
  <span className="bg-success/10 text-success flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs">
    <span className="font-semibold tabular-nums">+{value}</span>
    {label}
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
    className={cn(
      'col-start-1 row-start-1 transition-[opacity,filter] motion-reduce:transition-none',
      EASE,
      shown
        ? 'opacity-100 blur-none delay-150 duration-500'
        : 'opacity-0 blur-sm duration-200',
      className,
    )}
  >
    {children}
  </span>
)

/**
 * Ids of the newest `count` items of a feed that gains one item per loop
 * cycle: newest first, or oldest first for a feed that grows at its foot.
 */
export const feedIds = (
  cycle: number,
  count: number,
  order: 'newest' | 'oldest' = 'newest',
) =>
  Array.from({ length: count }, (_, index) =>
    order === 'newest' ? cycle - index : cycle - count + 1 + index,
  )

/** Picks the template for a feed id, cycling through `items`. */
export const pick = <T,>(items: readonly T[], id: number) =>
  items[((id % items.length) + items.length) % items.length]

/** Class for the item a feed just gained: it opens its own height. */
export const entering = (id: number, cycle: number) =>
  id === cycle && cycle > 0 && 'mk-enter'
