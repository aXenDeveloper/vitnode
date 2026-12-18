import {
  ArrowCounterClockwiseIcon,
  ArrowUpRightIcon,
  CaretDownIcon,
  CopyIcon,
  FlameIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react/ssr'
import { Slider } from '@vitnode/core/components/ui/slider'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import {
  createContext,
  type CSSProperties,
  startTransition,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useLocale, useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { REDUCED_MOTION } from '@/site/home/use-auto-advance'

const DEFAULTS = {
  sales: 2000,
  ops: 100,
  rate: 10,
  server: 12,
  circle: 199,
  ghost: 29,
  weglot: 87,
  auth: 35,
  seats: 3,
  seat: 19,
}
type Field = keyof typeof DEFAULTS

/** Slider range per field: `[max, step]`, all starting at 0. */
const RANGES: Record<Field, readonly [number, number]> = {
  sales: [20000, 100],
  ops: [2000, 5],
  rate: [30, 1],
  server: [500, 1],
  circle: [600, 1],
  ghost: [300, 1],
  weglot: [500, 1],
  auth: [500, 1],
  seats: [50, 1],
  seat: [200, 1],
}
const FIELDS = Object.keys(RANGES) as Field[]

const SOURCES = [
  ['Circle Business', 'https://circle.so/pricing'],
  ['Ghost Publisher', 'https://ghost.org/pricing/'],
  ['Weglot Pro', 'https://www.weglot.com/pricing'],
  ['Auth0 Essentials', 'https://auth0.com/pricing'],
  ['Zendesk Support Team', 'https://www.zendesk.com/pricing/'],
  [
    'Patreon Standard',
    'https://support.patreon.com/hc/en-us/articles/11111747095181-Creator-fees-overview',
  ],
] as const

const formatUsd = (locale: string, value: number) =>
  `$${Math.round(value).toLocaleString(locale, { useGrouping: true })}`

const useCosts = () => {
  const [values, setValues] = useState(DEFAULTS)
  const [annual, setAnnual] = useState(false)
  const { circle, ghost, weglot, auth, seats, seat, sales, rate, server, ops } =
    values
  const help = seats * seat
  const fee = (sales * rate) / 100
  const plans = circle + ghost + weglot + auth
  const stack = plans + help + fee
  const vitnode = server + ops + help

  return {
    values,
    setValues,
    annual,
    setAnnual,
    /** Scales a monthly amount to the chosen period. */
    scale: (value: number) => value * (annual ? 12 : 1),
    help,
    fee,
    plans,
    stack,
    vitnode,
    delta: stack - vitnode,
  }
}
type Costs = ReturnType<typeof useCosts>

/**
 * `armed`: the block sits below the fold and waits, numbers at $0.
 * `shown`: it scrolled in, so the entrance plays and numbers roll up.
 * `static`: visible on load or reduced motion, so nothing plays.
 */
type Phase = 'armed' | 'shown' | 'static'
const PhaseContext = createContext<Phase>('static')

const useReveal = () => {
  const ref = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('static')

  useEffect(() => {
    const node = ref.current

    if (!node || window.matchMedia(REDUCED_MOTION).matches) return

    // The first callback reports where the block sits on mount: on screen
    // means no entrance, below the fold arms it until it scrolls in.
    let armed = false
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return
        if (entry.isIntersecting) {
          observer.disconnect()
          if (armed) startTransition(() => setPhase('shown'))

          return
        }
        if (entry.boundingClientRect.top < 0) return
        armed = true
        startTransition(() => setPhase('armed'))
      },
      { rootMargin: '0px 0px -15% 0px' },
    )

    observer.observe(node)

    return () => {
      observer.disconnect()
    }
  }, [])

  return { phase, ref }
}

/**
 * A dollar amount whose digits roll to each new value. Armed blocks hold $0 so
 * the digits roll up when the block scrolls in.
 */
const Amount = ({ value }: { value: number }) => {
  const locale = useLocale()
  const phase = use(PhaseContext)
  const formatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
        useGrouping: true,
      }),
    [locale],
  )

  return (
    <span className="biz-amount">
      $
      <SlidingNumber
        formatter={formatter}
        value={phase === 'armed' ? 0 : Math.round(value)}
      />
    </span>
  )
}

/** How each field's value is spoken by screen readers. */
const fieldFormat = (field: Field): Intl.NumberFormatOptions | undefined =>
  field === 'rate'
    ? { style: 'unit', unit: 'percent' }
    : field === 'seats'
      ? undefined
      : { currency: 'USD', maximumFractionDigits: 0, style: 'currency' }

const CostSlider = ({ model, field }: { field: Field; model: Costs }) => {
  const t = useTranslations('site.home.business.fields')
  const locale = useLocale()
  const { values, setValues } = model
  const [max, step] = RANGES[field]
  const value = values[field]
  const label = t(field)
  const formatter = useMemo(
    () => new Intl.NumberFormat(locale, fieldFormat(field)),
    [field, locale],
  )
  return (
    <div className="grid content-end text-sm font-medium">
      <span className="flex items-end justify-between gap-2">
        {label}
        <strong className="tabular-nums">
          <SlidingNumber formatter={formatter} value={value} />
        </strong>
      </span>
      <Slider
        aria-label={label}
        className="flex h-11 items-center"
        format={fieldFormat(field)}
        locale={locale}
        max={max}
        min={0}
        onValueChange={(next) => setValues({ ...values, [field]: next })}
        step={step}
        value={value}
      />
    </div>
  )
}

const Period = ({ model }: { model: Costs }) => {
  const t = useTranslations('site.home.business.period')

  return (
    <div aria-label={t('label')} className="biz-period" role="group">
      {[false, true].map((annual) => (
        <button
          aria-pressed={model.annual === annual}
          key={String(annual)}
          onClick={() => model.setAnnual(annual)}
          type="button"
        >
          {annual ? t('year') : t('month')}
        </button>
      ))}
    </div>
  )
}

/** Flickers only while on screen; the flag is set on the node, not in state. */
const Fire = () => {
  const ref = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const node = ref.current

    if (!node) return

    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute('data-lit', entry?.isIntersecting ?? false)
    })

    observer.observe(node)

    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <svg aria-hidden className="biz-fire" ref={ref} viewBox="0 0 360 160">
      <path
        d="M38 160Q20 103 70 60Q61 97 111 101Q96 51 149 14Q144 51 189 73Q221 51 215 5Q272 48 247 102Q283 90 291 51Q343 110 316 160"
        fill="var(--color-orange-500)"
      />
      <path
        d="M64 160Q51 138 80 96Q90 126 124 120Q160 92 159 50Q184 67 178 107Q214 92 232 60Q251 113 235 135Q278 131 293 95Q316 139 288 160"
        fill="var(--color-amber-400)"
      />
      <path
        d="M118 160Q111 133 146 117Q151 132 166 133Q194 121 201 91Q217 111 210 141L252 126Q257 150 248 160"
        fill="var(--color-yellow-100)"
      />
    </svg>
  )
}

const Bill = ({ model, period }: { model: Costs; period: string }) => {
  const t = useTranslations('site.home.business')
  const { phase, ref } = useReveal()
  const { values, scale, help, fee, stack, vitnode } = model
  const rows = [
    ['circle', 'Circle', t('fields.circle'), values.circle, 0],
    ['ghost', 'Ghost', t('fields.ghost'), values.ghost, 0],
    ['weglot', 'Weglot', t('fields.weglot'), values.weglot, 0],
    ['auth', 'Auth0', t('fields.auth'), values.auth, 0],
    ['help', `Zendesk × ${values.seats}`, t('bill.helpdesk'), help, help],
    ['fee', `Patreon ${values.rate}%`, t('bill.fee'), fee, 0],
    ['hosting', t('bill.hosting'), '', 0, values.server + values.ops],
  ] as const

  return (
    <div className="biz-stove vn-gold" data-reveal={phase} ref={ref}>
      <PhaseContext value={phase}>
        <div className="biz-slip">
          <div className="flex items-center justify-between gap-2">
            <strong className="flex items-center gap-2">
              <FlameIcon
                aria-hidden
                className="size-4.5 shrink-0 text-warn"
                weight="duotone"
              />
              {t('bill.title')}
            </strong>
            <HomePet className="h-12 w-11" state="coffee" />
          </div>
          <table className="biz-bill">
            <caption className="sr-only">SaaS vs VitNode · {period}</caption>
            <thead>
              <tr>
                <th scope="col">{t('bill.item')}</th>
                <th scope="col">SaaS</th>
                <th scope="col">VitNode</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([id, name, description, saas, local], index) => (
                <tr key={id} style={{ '--i': index } as CSSProperties}>
                  <th scope="row">
                    {name} <span>{description}</span>
                  </th>
                  <td>
                    <Amount value={scale(saas)} />
                  </td>
                  <td>
                    <Amount value={scale(local)} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{period}</th>
                <td>
                  <Amount value={scale(stack)} />
                </td>
                <td>
                  <Amount value={scale(vitnode)} />
                </td>
              </tr>
            </tfoot>
          </table>
          <div className="vn-barcode h-6" />
        </div>
        <div className="biz-grate">
          <Fire />
        </div>
      </PhaseContext>
    </div>
  )
}

const Result = ({ model, period }: { model: Costs; period: string }) => {
  const t = useTranslations('site.home.business.outcome')
  const { phase, ref } = useReveal()
  const { delta, scale } = model

  return (
    <div className="biz-result" data-reveal={phase} ref={ref}>
      <PhaseContext value={phase}>
        <div aria-live="polite" className="grid gap-1">
          <strong className="biz-big" data-saving={delta > 0}>
            <Amount value={scale(Math.abs(delta))} />
          </strong>
          <span className="text-sm font-medium">
            {delta === 0 ? t('same') : delta > 0 ? t('less') : t('more')}
            <span> · {period}</span>
          </span>
        </div>
      </PhaseContext>
      <Period model={model} />
    </div>
  )
}

const Assumptions = ({ model }: { model: Costs }) => {
  const t = useTranslations('site.home.business')
  const locale = useLocale()
  const { values, setValues, stack, vitnode, help, fee, plans } = model
  // A notice belongs to the values it was copied from: changing any of them
  // hides it.
  const [notice, setNotice] = useState<{ for: typeof values; text: string }>()
  const usd = (value: number) => formatUsd(locale, value)

  const copy = async () => {
    const config = FIELDS.map(
      (field) => `${t(`fields.${field}`)}: ${values[field]}`,
    ).join('\n')

    try {
      await navigator.clipboard.writeText(
        `USD / ${t('settings.month')}\n${config}\nSaaS: ${usd(stack)}\nVitNode: ${usd(vitnode)}`,
      )
      setNotice({ for: values, text: t('settings.copied') })
    } catch {
      setNotice({ for: values, text: t('settings.clipboard_error') })
    }
  }

  return (
    <details className="mk-fold biz-settings text-sm leading-relaxed">
      <summary>
        <SlidersHorizontalIcon
          aria-hidden
          className="size-4.5 shrink-0"
          weight="duotone"
        />
        {t('settings.summary')}
        <CaretDownIcon
          aria-hidden
          className="size-4.5 shrink-0 ml-auto"
          weight="duotone"
        />
      </summary>
      <div>
        <div className="grid gap-5 pt-4 pb-3">
          <p>{t('settings.intro')}</p>
          <div className="grid gap-x-9 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.filter((field) => field !== 'sales' && field !== 'ops').map(
              (field) => (
                <CostSlider field={field} key={field} model={model} />
              ),
            )}
          </div>
          <div className="grid gap-1 tabular-nums">
            <strong>
              SaaS: {usd(plans)} + {usd(help)} ({t('settings.support')}) +{' '}
              {usd(fee)} ({values.rate}% × {usd(values.sales)}) = {usd(stack)}
            </strong>
            <strong>
              VitNode: {usd(values.server)} + {usd(values.ops)} + {usd(help)} (
              {t('settings.support')}) = {usd(vitnode)}
            </strong>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <button onClick={() => setValues(DEFAULTS)} type="button">
              <ArrowCounterClockwiseIcon
                aria-hidden
                className="size-4.5 shrink-0"
                weight="duotone"
              />
              {t('settings.reset')}
            </button>
            <button onClick={() => void copy()} type="button">
              <CopyIcon
                aria-hidden
                className="size-4.5 shrink-0"
                weight="duotone"
              />
              {t('settings.copy')}
            </button>
            <span role="status">
              {notice?.for === values ? notice.text : ''}
            </span>
          </div>
          <p>{t('settings.note')}</p>
          <p>{t('settings.sources')}</p>
          <div className="flex flex-wrap gap-x-5">
            {SOURCES.map(([label, url]) => (
              <a
                className="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline"
                href={url}
                key={label}
                rel="noreferrer"
                target="_blank"
              >
                {label}
                <ArrowUpRightIcon
                  aria-hidden
                  className="size-4.5 shrink-0"
                  weight="duotone"
                />
              </a>
            ))}
          </div>
        </div>
      </div>
    </details>
  )
}

/**
 * Home page cost calculator: a SaaS stack against VitNode, with a sample bill
 * burning on a stove. Amounts roll up when the block scrolls in and follow
 * the sliders.
 */
export const Business = () => {
  const t = useTranslations('site.home.business')
  const model = useCosts()
  const period = model.annual ? t('period.per_year') : t('period.per_month')

  return (
    <section
      aria-labelledby="business-title"
      className="vn-section biz"
      id="business"
    >
      <div className="vn-wrap biz-wrap">
        <div className="biz-split">
          <div className="biz-lead">
            <div className="vn-copy">
              <h2 id="business-title">
                {t('title')} <span>{t('accent')}</span>
              </h2>
              <p>{t('lead')}</p>
            </div>
            <div className="grid gap-1">
              <CostSlider field="sales" model={model} />
              <CostSlider field="ops" model={model} />
            </div>
            <Result model={model} period={period} />
          </div>
          <Bill model={model} period={period} />
        </div>
        <Assumptions model={model} />
      </div>
    </section>
  )
}
