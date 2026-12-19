import { ArrowUpRightIcon } from '@phosphor-icons/react/ssr'
import { useTranslations } from 'use-intl'

import { appPictures } from '@/site/home/sections/core-features'
import { SCREEN_SIZE, SCREENS } from '@/site/marketing/screens'
import { useSiteHref } from '@/site/marketing/use-site-href'

export const Features = () => {
  const siteHref = useSiteHref()
  const t = useTranslations('site.home.features')

  return (
    <section
      aria-labelledby="features-title"
      className="vn-section vn-ink"
      id="features"
    >
      <div className="vn-wrap">
        <h2 id="features-title">{t('title')}</h2>
        <div className="vn-ink-grid">
          {appPictures.map(({ id, tone, Picture, href }) => (
            <article
              aria-label={t(`cards.${id}.label`)}
              className={`vn-ink-tile vn-ink-${id} vn-ink-${tone}`}
              key={id}
            >
              <a className="vn-ink-copy" href={siteHref(href)}>
                <span>
                  {t(`cards.${id}.label`)}
                  <ArrowUpRightIcon
                    aria-hidden
                    className="size-5"
                    weight="duotone"
                  />
                </span>
                <h3>{t(`cards.${id}.title`)}</h3>
                <p>{t(`cards.${id}.body`)}</p>
              </a>
              <div className="vn-ink-scene">
                {id === 'payments' && (
                  <img
                    alt=""
                    className="vn-ink-back"
                    decoding="async"
                    height={SCREEN_SIZE.height}
                    loading="lazy"
                    src={SCREENS.shop.dark.small}
                    width={SCREEN_SIZE.width}
                  />
                )}
                <div className="vn-ink-demo">
                  <Picture />
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
