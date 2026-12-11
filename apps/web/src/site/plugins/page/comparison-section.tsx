import { Check, X } from 'lucide-react'

import { MarketingSection, SectionHeading } from '@/site/marketing/shared'

import type { ComparisonSpec } from './types'

import { Marked } from './parts'

/**
 * Replaces repetitive screenshot strips with a concrete, scannable comparison
 * between stitched alternatives and the VitNode plugin.
 */
export const ComparisonSection = ({
  comparison,
}: {
  comparison: ComparisonSpec
}) => (
  <MarketingSection id="compare" labelledBy="plugin-compare">
    <SectionHeading
      align="center"
      eyebrow={comparison.eyebrow}
      id="plugin-compare"
      title={<Marked mark={comparison.mark} title={comparison.title} />}
    >
      {comparison.lead}
    </SectionHeading>

    <div className="bg-card overflow-hidden rounded-3xl border shadow-sm">
      <div className="bg-muted/60 hidden grid-cols-12 gap-4 border-b px-6 py-4 text-xs font-semibold tracking-wide uppercase md:grid">
        <span className="text-muted-foreground col-span-3">What matters</span>
        <span className="text-muted-foreground col-span-4">
          {comparison.alternativeLabel}
        </span>
        <span className="text-primary col-span-5">
          {comparison.vitnodeLabel}
        </span>
      </div>

      <ul className="divide-y">
        {comparison.rows.map((row) => (
          <li
            className="grid gap-3 px-5 py-4 sm:px-6 sm:py-5 md:grid-cols-12 md:items-start md:gap-4"
            key={row.criterion}
          >
            <p className="text-sm font-semibold md:col-span-3">
              {row.criterion}
            </p>
            <p className="text-muted-foreground flex items-start gap-2.5 text-sm leading-relaxed text-pretty md:col-span-4">
              <span className="bg-muted text-muted-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full">
                <X aria-hidden className="size-3" strokeWidth={2.75} />
              </span>
              <span>{row.alternative}</span>
            </p>
            <p className="flex items-start gap-2.5 text-sm leading-relaxed font-medium text-pretty md:col-span-5">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Check aria-hidden className="size-3" strokeWidth={2.75} />
              </span>
              <span>{row.vitnode}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  </MarketingSection>
)
