import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowDown, ArrowRightLeft, Check } from 'lucide-react'

import type { MigrationSpec } from './types'

import { BlockEyebrow, FeatureMark, Marked } from './parts'

export const MigrationSection = ({
  migration,
}: {
  migration: MigrationSpec
}) => (
  <section
    aria-labelledby="plugin-migrate"
    className="ps-wrap ps-block py-16 sm:py-24"
    id="migrate"
  >
    <div className="ps-copy">
      <BlockEyebrow Icon={ArrowRightLeft}>Why switch to VitNode?</BlockEyebrow>
      <h2 id="plugin-migrate">
        <Marked mark={migration.mark} title={migration.title} />
      </h2>
      <p>{migration.lead}</p>
    </div>
    <div className="mk-switch overflow-hidden rounded-3xl border bg-card text-card-foreground">
      <div aria-hidden className="hidden border-b font-semibold md:grid">
        <span>What changes</span>
        <span className="text-muted-foreground">
          {migration.alternativeLabel}
        </span>
        <span>{migration.vitnodeLabel}</span>
      </div>
      <dl className="divide-y">
        {migration.rows.map((row) => (
          <div
            className="grid text-sm leading-relaxed md:text-base"
            key={row.criterion}
          >
            <dt className="flex items-center gap-3 font-semibold">
              <FeatureMark Icon={row.Icon} tone={row.tone} />
              {row.criterion}
            </dt>
            <dd className="text-muted-foreground">
              <span className="font-medium md:sr-only">
                {migration.alternativeLabel}:{' '}
              </span>
              {row.alternative}
            </dd>
            <dd className="flex items-start gap-2 font-medium">
              <Check
                aria-hidden
                className="text-success mt-1 size-4 shrink-0"
                strokeWidth={3}
              />
              <span>
                <span className="sr-only">{migration.vitnodeLabel}: </span>
                {row.vitnode}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed text-pretty">
        VitNode charges no license fee or sales commission. Hosting, payment
        processing and optional AI services cost extra.
      </p>
      <a
        className={cn(
          buttonVariants({ size: 'lg', variant: 'outline' }),
          'ps-action',
        )}
        href="#add"
      >
        <ArrowDown aria-hidden /> See setup steps
      </a>
    </div>
  </section>
)
