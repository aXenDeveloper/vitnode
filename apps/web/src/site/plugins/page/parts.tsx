import type { LucideIcon } from 'lucide-react'

import { cn } from 'cn'

import type { Feature, MarkedTitle } from './types'

/** A title with its second half in muted foreground, matching `/plugins` (`ps-copy`). */
export const Marked = ({ mark, title }: MarkedTitle) => {
  const [before, after = ''] = title.split('{mark}')

  return (
    <>
      {before}
      <span className="text-muted-foreground">{mark}</span>
      {after}
    </>
  )
}

/** Eyebrow label matching `/plugins` (`.ps-label`). */
export const BlockEyebrow = ({
  children,
  Icon,
}: {
  children: React.ReactNode
  Icon?: LucideIcon
}) => (
  <p className="ps-label">
    {Icon ? <Icon aria-hidden className="text-primary" /> : null}
    {children}
  </p>
)

/** Tonal icon tile matching `/plugins` (`.ps-icon`), with a high-contrast dark variant. */
export const FeatureMark = ({
  Icon,
  isOnDark = false,
  tone,
}: {
  Icon: Feature['Icon']
  isOnDark?: boolean
  tone?: string
}) => (
  <span
    className={cn(
      'flex size-11 shrink-0 items-center justify-center rounded-2xl',
      isOnDark ? 'bg-primary/20 text-primary' : cn('ps-icon', tone),
    )}
  >
    <Icon aria-hidden className="size-5" />
  </span>
)

/** A feature's name and its few lines; `as` sets the heading level. */
export const FeatureText = ({
  as: Heading = 'h3',
  feature,
}: {
  as?: 'h3' | 'h4'
  feature: Feature
}) => (
  <div className="flex min-w-0 flex-col gap-1">
    <Heading className="leading-tight font-semibold">{feature.title}</Heading>
    <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
      {feature.text}
    </p>
  </div>
)

interface SegmentOption<T extends string> {
  className?: string
  Icon?: Feature['Icon']
  label: React.ReactNode
  /** The option's language, when its label is written in one. */
  lang?: string
  value: T
}

/**
 * A row of toggle buttons matching `/plugins` (`.ps-segments`), scrollable
 * sideways on narrow viewports without layout shift.
 */
export const Segmented = <T extends string>({
  className,
  label,
  onChange,
  options,
  value,
}: {
  className?: string
  /** What the group is called for assistive technology. */
  label: string
  onChange: (value: T) => void
  options: readonly SegmentOption<T>[]
  value: T
}) => (
  <div
    aria-label={label}
    className={cn(
      'mk-plugin-scroll bg-muted flex max-w-full gap-1 overflow-x-auto rounded-2xl p-1',
      className,
    )}
    role="group"
  >
    {options.map((option) => (
      <button
        aria-pressed={option.value === value}
        className={cn(
          'mk-plugin-seg inline-flex min-h-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-medium whitespace-nowrap pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0',
          option.value === value
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground',
          option.className,
        )}
        key={option.value}
        lang={option.lang}
        onClick={() => {
          onChange(option.value)
        }}
        type="button"
      >
        {option.Icon ? <option.Icon aria-hidden /> : null}
        {option.label}
      </button>
    ))}
  </div>
)

/**
 * Lays its children on one cell, so the box keeps the size of the largest
 * whichever is shown; the hidden ones fade out and leave the tab order.
 */
export const Stack = ({
  as: Tag = 'div',
  children,
  className,
}: {
  as?: 'div' | 'span'
  children: React.ReactNode
  className?: string
}) => <Tag className={cn('mk-plugin-stack grid', className)}>{children}</Tag>

/** One layer of a {@link Stack}. */
export const Layer = ({
  as: Tag = 'div',
  children,
  className,
  lang,
  shown,
}: {
  as?: 'div' | 'span'
  children: React.ReactNode
  className?: string
  lang?: string
  shown: boolean
}) => (
  <Tag
    aria-hidden={shown ? undefined : true}
    className={cn('mk-plugin-layer', className)}
    data-shown={shown ? '' : undefined}
    inert={!shown}
    lang={lang}
  >
    {children}
  </Tag>
)
