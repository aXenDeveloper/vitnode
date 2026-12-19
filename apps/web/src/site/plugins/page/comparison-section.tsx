import { ArrowDownIcon, CheckIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { useTranslations } from 'use-intl'

import type { MigrationSpec } from './types'

export const MigrationSection = ({
  migration,
}: {
  migration: MigrationSpec
}) => {
  const t = useTranslations('site.plugins.page')
  return (
    <section
      aria-labelledby="plugin-migrate"
      className="ps-wrap ps-block"
      id="migrate"
    >
      <div className="ps-copy">
        <h2 id="plugin-migrate">{migration.title}</h2>
        <p>{migration.lead}</p>
      </div>
      <div className="mk-switch overflow-hidden rounded-3xl border bg-card text-card-foreground">
        <div aria-hidden className="hidden border-b font-semibold md:grid">
          <span>{t('compare.changes')}</span>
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
                <row.Icon
                  aria-hidden
                  className="text-muted-foreground size-5 shrink-0"
                  weight="duotone"
                />
                {row.criterion}
              </dt>
              <dd className="text-muted-foreground">
                <span className="font-medium md:sr-only">
                  {migration.alternativeLabel}:{' '}
                </span>
                {row.alternative}
              </dd>
              <dd className="flex items-start gap-2 font-medium">
                <CheckIcon
                  aria-hidden
                  className="text-success mt-1 size-4 shrink-0"
                  weight="duotone"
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
          {t('compare.fees')}
        </p>
        <a
          className={cn(
            buttonVariants({ size: 'lg', variant: 'outline' }),
            'ps-action',
          )}
          href="#add"
        >
          <ArrowDownIcon aria-hidden weight="duotone" /> {t('compare.steps')}
        </a>
      </div>
    </section>
  )
}
