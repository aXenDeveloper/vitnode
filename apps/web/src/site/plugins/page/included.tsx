import { MarketingSection, SectionHeading } from '@/site/marketing/shared'

import type { PluginPageContent } from './types'

import { FeatureText, Marked } from './parts'

/** "Without extra work": what the plugin gets from the base every plugin stands on. */
export const IncludedSection = ({
  included,
}: {
  included: PluginPageContent['included']
}) => (
  <div className="bg-muted/40 border-y">
    <MarketingSection labelledBy="plugin-included">
      <SectionHeading
        eyebrow="Without extra work"
        id="plugin-included"
        title={<Marked mark={included.mark} title={included.title} />}
      >
        {included.text}
      </SectionHeading>
      <ul className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {included.items.map((item) => (
          <li className="flex items-start gap-4" key={item.key}>
            <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
              <item.Icon aria-hidden className="size-5" />
            </span>
            <FeatureText feature={item} />
          </li>
        ))}
      </ul>
    </MarketingSection>
  </div>
)
