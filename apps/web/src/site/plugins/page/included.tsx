import { Puzzle } from 'lucide-react'

import type { PluginPageContent } from './types'

import { BlockEyebrow, FeatureMark, FeatureText, Marked } from './parts'

/**
 * What every VitNode plugin inherits from `@vitnode/core` and the Content
 * Engine without burning AI coding tokens on boilerplate.
 */
export const IncludedSection = ({
  included,
}: {
  included: PluginPageContent['included']
}) => (
  <section aria-labelledby="plugin-included" className="ps-build">
    <div className="ps-wrap ps-block">
      <div className="ps-copy">
        <BlockEyebrow Icon={Puzzle}>{included.eyebrow}</BlockEyebrow>
        <h2 id="plugin-included">
          <Marked mark={included.mark} title={included.title} />
        </h2>
        <p>{included.text}</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {included.items.map((item) => (
          <li className="ps-sheet flex items-start gap-4" key={item.key}>
            <FeatureMark Icon={item.Icon} />
            <FeatureText feature={item} />
          </li>
        ))}
      </ul>
    </div>
  </section>
)
