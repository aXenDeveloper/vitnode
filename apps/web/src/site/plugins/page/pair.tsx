import { cn } from 'cn'

import type { PairCard, PluginPageContent } from './types'

import { Collage } from './collage'
import { LanguageCard } from './languages'
import { BlockEyebrow, FeatureMark, FeatureText, Marked } from './parts'

const TONE: Record<PairCard['tone'], string> = {
  dark: 'dark bg-background text-foreground border',
  light: 'ps-sheet',
  night: 'dark mk-plugin-night text-foreground border',
}

/**
 * One card of the pair. From 64rem up it spans three rows of the pair's grid
 * through `subgrid`, so its words, picture and features line up with the
 * other card's.
 */
const Card = ({ card }: { card: PairCard }) => {
  const titleId = `plugin-${card.id}`
  const isOnDark = card.tone !== 'light'

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'grid min-w-0 gap-8 rounded-3xl p-6 sm:p-8 lg:row-span-3 lg:grid-rows-subgrid',
        TONE[card.tone],
      )}
    >
      <div className="flex flex-col gap-3">
        <BlockEyebrow>{card.eyebrow}</BlockEyebrow>
        <h3
          className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
          id={titleId}
        >
          <Marked mark={card.mark} title={card.title} />
        </h3>
        <p className="text-muted-foreground leading-relaxed text-pretty">
          {card.lead}
        </p>
      </div>

      {card.demo ? (
        <LanguageCard demo={card.demo} />
      ) : (
        <Collage className="self-center" mode="raise" spec={card.collage} />
      )}

      <ul className="flex flex-col gap-5 border-t pt-6">
        {card.features.map((feature) => (
          <li className="flex items-start gap-4" key={feature.key}>
            <FeatureMark Icon={feature.Icon} isOnDark={isOnDark} />
            <FeatureText as="h4" feature={feature} />
          </li>
        ))}
      </ul>
    </article>
  )
}

/** A `/plugins`-styled heading over two aligned cards side by side. */
export const PairSection = ({ pair }: { pair: PluginPageContent['pair'] }) => (
  <section
    aria-labelledby="plugin-pair"
    className="ps-wrap ps-block py-16 sm:py-24"
  >
    <div className="ps-copy">
      <BlockEyebrow>{pair.eyebrow}</BlockEyebrow>
      <h2 id="plugin-pair">
        <Marked mark={pair.mark} title={pair.title} />
      </h2>
      <p>{pair.text}</p>
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      {pair.cards.map((card) => (
        <Card card={card} key={card.id} />
      ))}
    </div>
  </section>
)
