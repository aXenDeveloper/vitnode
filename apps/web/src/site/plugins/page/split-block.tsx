import { cn } from 'cn'

import type { SplitBlock } from './types'

import { Collage } from './collage'
import { BlockEyebrow, FeatureMark, FeatureText, Marked } from './parts'

/**
 * One block: the collage on one side, the words and three features on the
 * other. In the markup the collage stands between the words and the
 * features, which is the order a phone shows them in. `isFlipped` puts the
 * collage on the right.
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
      className="mk-section-anchor container mx-auto px-4 py-10 sm:px-6 sm:py-14"
    >
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
        <div
          className={cn(
            'flex flex-col gap-5 lg:row-start-1 lg:self-end',
            words,
          )}
        >
          <BlockEyebrow>{block.eyebrow}</BlockEyebrow>
          <h2
            className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
            id={titleId}
          >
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
