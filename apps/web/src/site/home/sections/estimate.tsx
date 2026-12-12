import { Slider } from '@vitnode/core/components/ui/slider'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'

const defaults = { plugin: 35, manual: 2800, context: 2700, density: 10 }

const controls = [
  ['plugin', 5, 250, 5],
  ['manual', 250, 6000, 50],
  ['density', 1, 25, 1],
  ['context', 0, 30000, 100],
] as const

/** Token estimate shared by the hero's trust row and the Studio section. */
export const useEstimate = () => {
  const [inputs, update] = useState(defaults)
  const { plugin, manual, context, density } = inputs
  const before = context + manual * density
  const after = context + plugin * density
  const savings = (1 - after / before) * 100
  const percent =
    savings > 99 || savings < 1
      ? Number(savings.toFixed(1))
      : Math.round(savings)
  return { inputs, update, before, after, percent }
}

export type EstimateModel = ReturnType<typeof useEstimate>

/** Stands in for a number inside a translated message; see {@link Rolling}. */
const SLOT = '\u0000'
export const slot = (index: number) => `${SLOT}${index}${SLOT}`

/**
 * A translated message whose numbers roll to each new value. Translate it with
 * `slot(i)` in place of the i-th number, so the words stay the translator's.
 */
export const Rolling = ({
  text,
  values,
}: {
  text: string
  values: number[]
}) => {
  const locale = useLocale()
  const formatter = useMemo(() => new Intl.NumberFormat(locale), [locale])

  return text
    .split(SLOT)
    .map((part, index) =>
      index % 2 === 0 ? (
        part
      ) : (
        <SlidingNumber
          formatter={formatter}
          key={`slot-${part}`}
          value={values[Number(part)] ?? 0}
        />
      ),
    )
}

const Comparison = ({ model }: { model: EstimateModel }) => {
  const t = useTranslations('site.home.studio.estimate')
  const { before, after } = model
  return (
    <div className="grid gap-4 text-sm tabular-nums">
      {[before, after].map((total, index) => (
        <div className="grid gap-2" key={index === 0 ? 'before' : 'after'}>
          <div className="flex flex-wrap justify-between gap-2">
            <span>{index === 0 ? t('from_scratch') : 'Content Engine'}</span>
            <strong>
              <Rolling
                text={t('tokens', { count: slot(0) })}
                values={[total]}
              />
            </strong>
          </div>
          <div
            aria-hidden
            className="bg-muted h-2 overflow-hidden rounded-full"
          >
            <div
              className={`ce-bar h-full rounded-full ${index === 0 ? 'bg-muted-foreground/50' : 'bg-primary'}`}
              style={{ transform: `scaleX(${total / before})` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

export const Estimate = ({ model }: { model: EstimateModel }) => {
  const t = useTranslations('site.home.studio.estimate')
  const locale = useLocale()
  const { inputs, update, percent, before, after } = model
  return (
    <div
      className="ce-estimate bg-background text-foreground rounded-2xl border"
      id="estimate"
    >
      <div className="ce-totals">
        <div>
          <span>{t('agent')}</span>
          <strong>
            <Rolling
              text={t('lines', { count: slot(0) })}
              values={[inputs.plugin]}
            />
          </strong>
        </div>
        <div>
          <span>{t('scratch_equivalent')}</span>
          <strong>
            <Rolling
              text={t('lines', { count: slot(0) })}
              values={[inputs.manual]}
            />
          </strong>
        </div>
        <div>
          <span>{t('example')}</span>
          <strong className="text-primary">
            <Rolling
              text={t('fewer', { percent: slot(0) })}
              values={[percent]}
            />
          </strong>
        </div>
      </div>
      <details>
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-5 py-3 text-sm font-medium">
          <SlidersHorizontal aria-hidden className="size-4 shrink-0" />
          {t('adjust')}
          <ChevronDown aria-hidden className="ml-auto size-4" />
        </summary>
        <div className="grid gap-5 px-5 pb-5 text-sm leading-relaxed">
          <div className="ce-controls">
            {controls.map(([key, min, max, step]) => (
              <div className="grid content-end" key={key}>
                <span className="flex justify-between gap-3">
                  {t(`controls.${key}`)}
                  <strong className="tabular-nums">
                    <Rolling text={slot(0)} values={[inputs[key]]} />
                  </strong>
                </span>
                <Slider
                  aria-label={t(`controls.${key}`)}
                  className="flex h-11 items-center"
                  locale={locale}
                  max={max}
                  min={min}
                  onValueChange={(next) => update({ ...inputs, [key]: next })}
                  step={step}
                  value={inputs[key]}
                />
              </div>
            ))}
          </div>
          <Comparison model={model} />
          <output className="font-medium">
            <Rolling
              text={t('difference', { count: slot(0), percent: slot(1) })}
              values={[before - after, percent]}
            />
          </output>
          <span className="text-muted-foreground">{t('note')}</span>
          <button
            className="flex min-h-11 w-fit items-center gap-2 font-medium underline-offset-4 hover:underline"
            onClick={() => update(defaults)}
            type="button"
          >
            <RotateCcw aria-hidden className="size-4" />
            {t('reset')}
          </button>
        </div>
      </details>
    </div>
  )
}
