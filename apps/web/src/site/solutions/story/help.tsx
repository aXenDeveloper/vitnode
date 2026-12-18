import { Slider } from '@vitnode/core/components/ui/slider'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { MagnifyingGlassIcon } from '@vitnode/core/icons/magnifying-glass'
import { PlusIcon } from '@vitnode/core/icons/plus'
import { useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'

const fields = [
  ['tickets', 0, 3000, 25, ''],
  ['minutes', 1, 30, 1, ' min'],
  ['cost', 0, 120, 5, ''],
  ['resolved', 0, 100, 5, '%'],
] as const
const defaults = [500, 8, 30, 40]
const formats = (locale: string) => ({
  count: new Intl.NumberFormat(locale),
  hours: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
  money: new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }),
})
const guides = ['kiti', 'phone', 'photo', 'email'] as const

export const HelpDemo = () => {
  const t = useTranslations('site.solutions.demos.help')
  const locale = useLocale()
  const { count, hours: hoursFormat, money } = formats(locale)
  const [values, set] = useState(defaults)
  const hours = (values[0] * values[1] * values[3]) / 6000
  return (
    <div className="sh-demo">
      <div className="sh-bill">
        <div className="flex items-center justify-between gap-2">
          <strong>{t('title')}</strong>
          <button
            className="sp-link text-sm"
            onClick={() => set(defaults)}
            type="button"
          >
            <ArrowCounterClockwiseIcon aria-hidden size={16} />
            {t('reset')}
          </button>
        </div>
        {fields.map(([id, min, max, step, suffix], i) => (
          <div key={id}>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span>{t(`fields.${id}`)}</span>
              <strong className="sh-value">
                <SlidingNumber
                  formatter={i === 2 ? money : count}
                  value={values[i]}
                />
                {suffix}
              </strong>
            </div>
            <Slider
              aria-label={t(`fields.${id}`)}
              className="flex h-11 items-center"
              locale={locale}
              max={max}
              min={min}
              onValueChange={(n) =>
                set(values.map((v, j) => (j === i ? n : v)))
              }
              step={step}
              value={values[i]}
            />
          </div>
        ))}
      </div>
      <div className="sh-result">
        <HomePet className="h-20 w-18" state="coffee" />
        <div aria-live="polite">
          <div className="sh-value sh-total">
            <SlidingNumber formatter={hoursFormat} value={hours} /> h
          </div>
          <p>{t('hours')}</p>
        </div>
        <div>
          <strong className="sh-value text-2xl">
            <SlidingNumber formatter={money} value={hours * values[2]} />
          </strong>
          <p>{t('money')}</p>
        </div>
        <p className="text-sm leading-relaxed">{t('note')}</p>
      </div>
    </div>
  )
}

export const FindGuide = () => {
  const t = useTranslations('site.solutions.demos.help.find')
  const [query, set] = useState('')
  const hits = guides.filter((id) =>
    t(`guides.${id}.title`).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <section className="sp-row sp-container">
      <div className="sp-stack">
        <h2 className="sp-h2">{t('title')}</h2>
        <p className="sp-lead">{t('lead')}</p>
      </div>
      <div className="sh-find">
        <label className="flex h-14 items-center gap-3">
          <MagnifyingGlassIcon aria-hidden className="size-5" />
          <input
            aria-label={t('label')}
            className="min-w-0 flex-1 text-base"
            onChange={(e) => set(e.target.value)}
            placeholder={t('placeholder')}
            type="search"
            value={query}
          />
        </label>
        <div aria-live="polite">
          {!hits.length && <p className="py-5 text-pretty">{t('empty')}</p>}
          {hits.map((id) => (
            <details
              className="mk-fold sp-fold"
              key={id}
              open={hits.length === 1}
            >
              <summary>
                {t(`guides.${id}.title`)}
                <PlusIcon aria-hidden size={18} />
              </summary>
              <div>
                <p>{t(`guides.${id}.answer`)}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
