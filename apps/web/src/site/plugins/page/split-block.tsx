import { cn } from 'cn'

import type { SplitBlock } from './types'

import { Collage } from './collage'
import { BlockEyebrow, FeatureMark, FeatureText, Marked } from './parts'

/**
 * One block: the collage on one side, the words and three features on the
 * other, using `/plugins` (`ps-wrap`, `ps-copy`, `ps-icon`) typography and tokens.
 */
export const SplitSection = ({
  block,
  isFlipped = false,
}: {
  block: SplitBlock
  isFlipped?: boolean
}) => {
  const titleId = `plugin-${block.id}`
  const words = isFlipped ? 'lg:col-start-1' : 'lg:col-start-2'

  return (
    <section
      aria-labelledby={titleId}
      className="ps-wrap py-14 sm:py-20"
      id={block.id}
    >
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
        <div className={cn('ps-copy lg:row-start-1 lg:self-end', words)}>
          <BlockEyebrow>{block.eyebrow}</BlockEyebrow>
          <h2 id={titleId}>
            <Marked mark={block.mark} title={block.title} />
          </h2>
          <div className="flex max-w-2xl flex-col gap-4">
            {block.paragraphs.map((paragraph) => (
              <p
                className="text-muted-foreground text-lg leading-relaxed text-pretty"
                key={paragraph}
              >
                {paragraph}
              </p>
            ))}
          </div>
        </div>

        <Collage
          className={cn(
            'mx-auto w-full max-w-xl lg:row-span-2 lg:row-start-1 lg:max-w-none lg:self-center',
            isFlipped ? 'lg:col-start-2' : 'lg:col-start-1',
          )}
          mode="raise"
          spec={block.collage}
        />

        <ul
          className={cn(
            'grid gap-6 sm:grid-cols-3 lg:row-start-2 lg:self-start',
            words,
          )}
        >
          {block.features.map((feature) => (
            <li className="flex gap-4 sm:flex-col sm:gap-3" key={feature.key}>
              <FeatureMark Icon={feature.Icon} />
              <FeatureText feature={feature} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
