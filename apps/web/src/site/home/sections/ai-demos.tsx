import { Image, Languages, PenLine, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'

import { AiBudget } from '@/site/home/illustrations/ai-budget'
import { Brief, Lead, Providers } from '@/site/home/sections/demo'

const jobs = [
  ['translate', Languages, 1],
  ['alt', Image, 2],
  ['review', PenLine, 3],
] as const

export const Budget = () => {
  const t = useTranslations('site.home.ai')
  const locale = useLocale()
  const currency = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        currency: 'USD',
        maximumFractionDigits: 0,
        style: 'currency',
      }),
    [locale],
  )
  const usd = (amount: number) => currency.format(amount)
  const [limit, setLimit] = useState(8)
  const [spent, spend] = useState(0)
  const [job, pick] = useState(0)
  const remaining = Math.max(0, limit - spent)
  return (
    <div className="vn-wrap">
      <div className="vn-wide-head">
        <Lead accent={t('accent')} kicker={t('kicker')} title={t('title')}>
          {t('description')}
        </Lead>
        <Providers />
      </div>
      <div className="grid gap-4 pt-10">
        <AiBudget
          active={jobs[job][0]}
          budget={limit}
          formatter={currency}
          onChange={setLimit}
          spent={spent}
        />
        <div className="grid gap-3 md:grid-cols-3">
          {jobs.map(([id, Icon, cost], index) => (
            <button
              className="vn-budget-job"
              disabled={cost > remaining}
              key={id}
              onClick={() => {
                spend(spent + cost)
                pick(index)
              }}
              type="button"
            >
              <Icon aria-hidden />
              <span className="flex flex-col gap-1 text-start">
                <strong className="font-medium">{t(`jobs.${id}`)}</strong>
                <span className="text-muted-foreground text-sm">
                  {usd(cost)} · {t(cost > remaining ? 'over_limit' : 'run')}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong aria-live="polite" className="tabular-nums">
            {remaining ? t('left', { amount: usd(remaining) }) : t('paused')}
          </strong>
          <button
            className="vn-mini"
            onClick={() => {
              spend(0)
              setLimit(8)
              pick(0)
            }}
            type="button"
          >
            <RotateCcw aria-hidden />
            {t('reset')}
          </button>
        </div>
      </div>
      <Brief
        ai
        task="Add translation, image descriptions and draft review to a plugin. Use the existing VitNode AI budget and role permissions. Block unaffordable requests before calling a model and show usage in the admin panel."
      />
    </div>
  )
}
