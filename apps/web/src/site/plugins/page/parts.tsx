import { cn } from 'cn'

import { headingMark } from '@/site/marketing/shared'

import type { Feature, MarkedTitle } from './types'

/** A title with its marked words in the primary colour, where `{mark}` stands. */
export const Marked = ({ mark, title }: MarkedTitle) => {
  const [before, after = ''] = title.split('{mark}')

  return (
    <>
      {before}
      {headingMark(mark)}
      {after}
    </>
  )
}

/** The small spaced capitals above a block's title. */
export const BlockEyebrow = ({ children }: { children: React.ReactNode }) => (
  <p className="mk-plugin-eyebrow text-primary text-sm font-semibold uppercase">
    {children}
  </p>
)

/** A solid tile with a feature's icon. */
export const FeatureMark = ({ Icon }: { Icon: Feature['Icon'] }) => (
  <span className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-xl">
    <Icon aria-hidden className="size-5" />
  </span>
)

/** A feature's name and its few lines; `as` sets the heading level. */
export const FeatureText = ({
  as: Heading = 'h3',
  className,
  feature,
}: {
  as?: 'h3' | 'h4'
  className?: string
  feature: Feature
}) => (
  <div className={cn('flex min-w-0 flex-col gap-1', className)}>
    <Heading className="leading-tight font-semibold">{feature.title}</Heading>
    <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
      {feature.text}
    </p>
  </div>
)

export interface SegmentOption<T extends string> {
  className?: string
  Icon?: Feature['Icon']
  label: React.ReactNode
  /** The option's language, when its label is written in one. */
  lang?: string
  value: T
}

/**
 * A row of toggle buttons on a muted track, one of them pressed. 32px tall
 * under a mouse and 44px on a touch screen; the row scrolls sideways when
 * it is wider than its column.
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
      'mk-plugin-scroll bg-muted flex max-w-full gap-1 overflow-x-auto rounded-xl p-1',
      className,
    )}
    role="group"
  >
    {options.map((option) => (
      <button
        aria-pressed={option.value === value}
        className={cn(
          'mk-plugin-seg inline-flex h-8 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0',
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
