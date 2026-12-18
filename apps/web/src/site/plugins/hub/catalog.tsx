import { ArrowUpRightIcon } from '@phosphor-icons/react/ssr'
import { useTranslations } from 'use-intl'

const integrations = [
  {
    name: 'stripe',
    guide: 'payments/stripe',
  },
  {
    name: 'resend',
    guide: 'email/resend',
  },
  {
    name: 's3',
    guide: 'storage/s3-r2',
  },
  {
    name: 'elasticsearch',
    guide: 'search-elasticsearch',
  },
]

export const Integrations = () => {
  const t = useTranslations('site.plugins.hub.integrations')
  return (
    <section aria-labelledby="integrations" className="ps-wrap ps-split">
      <div className="ps-copy">
        <h2 id="integrations">{t('title')}</h2>
        <p>{t('lead')}</p>
      </div>
      <ul className="divide-y border-y">
        {integrations.map(({ name, guide }) => (
          <li key={name}>
            <a
              className="group flex items-center justify-between gap-4 py-5"
              href={`/docs/dev/${guide}`}
            >
              <span className="grid gap-1">
                <code className="font-semibold underline-offset-4 group-hover:underline">
                  <span className="text-muted-foreground font-normal">
                    @vitnode/
                  </span>
                  {name}
                </code>
                <span className="text-muted-foreground leading-relaxed">
                  {t(`items.${name}`)}
                </span>
              </span>
              <ArrowUpRightIcon
                aria-hidden
                className="size-5 shrink-0"
                weight="duotone"
              />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
