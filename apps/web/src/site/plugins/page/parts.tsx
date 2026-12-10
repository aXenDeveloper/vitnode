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
