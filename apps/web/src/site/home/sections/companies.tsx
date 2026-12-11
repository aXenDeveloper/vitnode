import type { LucideIcon } from 'lucide-react'

import { Link } from '@tanstack/react-router'
import { Slider } from '@vitnode/core/components/ui/slider'
import { cn } from 'cn'
import {
  ArrowRight,
  Check,
  Clock,
  CreditCard,
  Database,
  KeyRound,
  Languages,
  Layers,
  MessagesSquare,
  PenLine,
  Puzzle,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useId, useState } from 'react'
import { useFormatter, useTranslations } from 'use-intl'

import {
  headingMark,
  MarketingSection,
  SectionHeading,
  TextLink,
} from '@/site/marketing/shared'
import { SOLUTION_SLUGS, solutionEntry } from '@/site/solutions/catalog'

type ValueKey = 'account' | 'code' | 'control' | 'data' | 'languages' | 'stack'

const VALUES: readonly { doc: string; Icon: LucideIcon; key: ValueKey }[] = [
  { doc: 'dev/sso', Icon: KeyRound, key: 'account' },
  { doc: 'dev/audit-logs', Icon: ShieldCheck, key: 'control' },
  { doc: 'dev/architecture', Icon: Layers, key: 'stack' },
  { doc: 'dev/database', Icon: Database, key: 'data' },
  { doc: 'content-engine/localization', Icon: Languages, key: 'languages' },
  { doc: 'guides/first-plugin', Icon: Puzzle, key: 'code' },
]

type StackFeatureKey = 'ai' | 'blog' | 'forum' | 'memberships' | 'search'

const STACK_FEATURES: readonly {
  baseMonthly: number
  Icon: LucideIcon
  key: StackFeatureKey
  weeks: number
}[] = [
  { baseMonthly: 100, Icon: MessagesSquare, key: 'forum', weeks: 4 },
  { baseMonthly: 35, Icon: PenLine, key: 'blog', weeks: 2 },
  { baseMonthly: 89, Icon: CreditCard, key: 'memberships', weeks: 3 },
  { baseMonthly: 45, Icon: Search, key: 'search', weeks: 2 },
  { baseMonthly: 49, Icon: Sparkles, key: 'ai', weeks: 2 },
]

const CORE_WEEKS = 4
const MIN_MEMBERS = 100
const DECADES = 4
const SLIDER_MAX = 100
const SLIDER_START = 40

/** Maps the slider onto 100 to 1,000,000 members, two significant digits. */
const membersAt = (position: number) => {
  const raw = MIN_MEMBERS * 10 ** ((position / SLIDER_MAX) * DECADES)
  const magnitude = 10 ** (Math.floor(Math.log10(raw)) - 1)

  return Math.round(raw / magnitude) * magnitude
}

/** Realistic SaaS tier multiplier as active members grow from 100 to 1,000,000. */
const saasMultiplier = (position: number) => 1 + (position / SLIDER_MAX) * 7

const HEX = { columns: 16, radius: 10, rows: 4 }
const HEX_WIDTH = Math.sqrt(3) * HEX.radius
const HEX_ROW = HEX.radius * 1.5
const HEX_POINTS = Array.from({ length: 6 }, (_, corner) => {
  const angle = (Math.PI / 3) * corner - Math.PI / 2

  return `${(Math.cos(angle) * (HEX.radius - 1.5)).toFixed(2)},${(Math.sin(angle) * (HEX.radius - 1.5)).toFixed(2)}`
}).join(' ')

/** Honeycomb cells, ordered left to right so the crowd grows from one side. */
const CELLS = Array.from({ length: HEX.columns * HEX.rows }, (_, index) => {
  const row = index % HEX.rows
  const column = Math.floor(index / HEX.rows)

  return {
    x: HEX_WIDTH * (column + 0.5 + (row % 2) * 0.5),
    y: HEX.radius + row * HEX_ROW,
  }
})

const VIEW_BOX = `0 0 ${(HEX_WIDTH * (HEX.columns + 0.5)).toFixed(2)} ${HEX.radius * 2 + (HEX.rows - 1) * HEX_ROW}`

const MemberMeter = () => {
  const t = useTranslations('site.home.companies.meter')
  const format = useFormatter()
  const [position, setPosition] = useState(SLIDER_START)
  const [selected, setSelected] = useState<Record<StackFeatureKey, boolean>>({
    ai: false,
    blog: true,
    forum: true,
    memberships: true,
    search: false,
  })
  const labelId = useId()
  const filled = Math.max(2, Math.round((position / SLIDER_MAX) * CELLS.length))

  const activeFeatures = STACK_FEATURES.filter(({ key }) => selected[key])
  const baseSaas = activeFeatures.reduce(
    (sum, item) => sum + item.baseMonthly,
    0,
  )
  const monthlySaas =
    Math.round((baseSaas * saasMultiplier(position)) / 10) * 10
  const scratchWeeks =
    CORE_WEEKS + activeFeatures.reduce((sum, item) => sum + item.weeks, 0)

  const toggleFeature = (key: StackFeatureKey) => {
    setSelected((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      // Keep at least one feature enabled so the comparison stays meaningful.
      const hasAny = Object.values(next).some(Boolean)

      return hasAny ? next : prev
    })
  }

  return (
    <div
      className="bg-muted dark:bg-card flex flex-col justify-between gap-6 rounded-3xl p-6 sm:p-8 lg:col-span-5"
      data-visual
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-muted-foreground text-xs font-medium">
            {t('stack_label')}
          </span>
          <div className="flex flex-wrap gap-1.5" role="group">
            {STACK_FEATURES.map(({ Icon, key }) => {
              const isOn = selected[key]

              return (
                <button
                  aria-pressed={isOn}
                  className={cn(
                    'mk-press inline-flex h-8 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors pointer-coarse:h-10',
                    isOn
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'bg-background text-muted-foreground hover:text-foreground',
                  )}
                  key={key}
                  onClick={() => {
                    toggleFeature(key)
                  }}
                  type="button"
                >
                  {isOn ? (
                    <Check aria-hidden className="size-3.5" />
                  ) : (
                    <Icon aria-hidden className="size-3.5" />
                  )}
                  {t(`features.${key}`)}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-4 pt-1">
          <span className="text-muted-foreground text-sm" id={labelId}>
            {t('members')}
          </span>
          <span className="text-2xl font-semibold tabular-nums">
            {format.number(membersAt(position))}
          </span>
        </div>
        <svg aria-hidden className="h-auto w-full" viewBox={VIEW_BOX}>
          {CELLS.map(({ x, y }, index) => (
            <polygon
              className={cn(
                'mk-cell',
                index < filled ? 'fill-primary' : 'fill-foreground/10',
              )}
              key={`${x}-${y}`}
              points={HEX_POINTS}
              transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}
            />
          ))}
        </svg>
        <Slider
          aria-labelledby={labelId}
          className="**:data-[slot=slider-track]:bg-foreground/10"
          max={SLIDER_MAX}
          onValueChange={(value) => {
            setPosition(typeof value === 'number' ? value : (value[0] ?? 0))
          }}
          value={[position]}
        />
      </div>

      <div className="grid gap-3 border-t pt-5 sm:grid-cols-2">
        <div className="bg-background/70 flex flex-col justify-between gap-2 rounded-2xl border p-4">
          <span className="text-muted-foreground text-xs font-medium">
            {t('saas_label')}
          </span>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">
            {format.number(monthlySaas, {
              currency: 'USD',
              maximumFractionDigits: 0,
              style: 'currency',
            })}
            <span className="text-muted-foreground text-sm font-normal">
              {t('saas_unit')}
            </span>
          </p>
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Clock aria-hidden className="size-3.5 shrink-0" />
            <span>
              {t('scratch_label')}:{' '}
              <strong className="text-foreground font-medium">
                {t('scratch_weeks', { weeks: scratchWeeks })}
              </strong>
            </span>
          </p>
        </div>

        <div className="border-primary/40 bg-primary/8 flex flex-col justify-between gap-2 rounded-2xl border p-4">
          <span className="text-primary text-xs font-semibold">
            {t('vitnode_label')}
          </span>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">
            {format.number(0, {
              currency: 'USD',
              maximumFractionDigits: 0,
              style: 'currency',
            })}
          </p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {t('vitnode_sub')}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <p className="text-sm leading-relaxed font-medium text-pretty">
          {t('caption')}
        </p>
        <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
          {t('note')}
        </p>
      </div>
    </div>
  )
}

export const CompaniesSection = () => {
  const t = useTranslations('site.home.companies')

  return (
    <MarketingSection id="companies" labelledBy="companies-title">
      <SectionHeading
        eyebrow={t('eyebrow')}
        id="companies-title"
        title={t.rich('title', { mark: headingMark })}
      >
        {t('description')}
      </SectionHeading>

      <div className="grid gap-4 lg:grid-cols-12">
        <MemberMeter />

        <ul className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
          {VALUES.map(({ doc, Icon, key }) => (
            <li key={key}>
              <Link
                className="mk-lift bg-muted dark:bg-card flex h-full flex-col gap-2 rounded-3xl p-6"
                params={{ _splat: doc }}
                to="/docs/$"
              >
                <span className="flex items-center gap-2.5 font-semibold">
                  <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  {t(`values.${key}.title`)}
                </span>
                <span className="text-muted-foreground text-sm leading-relaxed text-pretty">
                  {t(`values.${key}.desc`)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-4">
        <ul className="flex flex-wrap items-center gap-2">
          {SOLUTION_SLUGS.map((slug) => (
            <li key={slug}>
              <Link
                className="mk-lift bg-muted dark:bg-card group flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium"
                params={{ slug }}
                to="/solutions/$slug"
              >
                {solutionEntry(slug).name}
                <ArrowRight
                  aria-hidden
                  className="text-muted-foreground size-4 transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
          <li className="px-2">
            <TextLink className="text-sm" to="/solutions">
              {t('solutions')}
            </TextLink>
          </li>
        </ul>
      </div>
    </MarketingSection>
  )
}
