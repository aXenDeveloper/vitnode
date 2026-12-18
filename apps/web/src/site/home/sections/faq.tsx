import { ArrowUpRightIcon } from '@vitnode/core/icons/arrow-up-right'
import { BookOpenIcon } from '@vitnode/core/icons/book-open'
import { PlusIcon } from '@vitnode/core/icons/plus'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { LICENSE_URL } from '@/site/marketing/links'
import { useSiteHref } from '@/site/marketing/use-site-href'

const questions = [
  ['ai_build', '#plugins'],
  ['plugins', '/plugins'],
  ['custom', '/docs/content-engine'],
  ['commerce', '/docs/dev/payments'],
  ['saas', '/docs/dev/payments'],
  ['costs', LICENSE_URL],
  ['ai_provider', '/solutions/ai'],
  ['developer', '/docs/dev/setup'],
] as const

const Tips = () => {
  const t = useTranslations('site.home.faq')
  const [index, setIndex] = useState(0)
  return (
    <div className="vn-faq-tip">
      <HomePet
        className="vn-companion"
        label={t('tabby_label')}
        onPress={() => setIndex((n) => (n + 1) % 3)}
        state={index === 2 ? 'love' : 'thinking'}
      />
      <div role="status">
        <span className="vn-in" key={index}>
          {t(`tips.${index}`)}
        </span>
      </div>
    </div>
  )
}

export const FAQ = () => {
  const siteHref = useSiteHref()
  const t = useTranslations('site.home.faq')
  return (
    <section aria-labelledby="faq-title" className="vn-faq" id="faq">
      <div className="vn-wrap">
        <div className="vn-faq-lead">
          <h2 id="faq-title">{t('title')}</h2>
          <Tips />
          <a href="/docs/dev">
            <BookOpenIcon aria-hidden size={18} />
            {t('docs')}
          </a>
        </div>
        <div>
          {questions.map(([id, href], i) => (
            <details className="mk-fold" key={id} open={i === 0}>
              <summary>
                {t(`items.${id}.question`)}
                <PlusIcon aria-hidden size={19} />
              </summary>
              <div>
                <div className="vn-faq-answer">
                  <p>{t(`items.${id}.answer`)}</p>
                  <a href={siteHref(href)}>
                    {t(`items.${id}.link`)}
                    <ArrowUpRightIcon aria-hidden size={17} />
                  </a>
                </div>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
