import type { LucideIcon } from 'lucide-react'

import { Link } from '@tanstack/react-router'
import { Slider } from '@vitnode/core/components/ui/slider'
import { cn } from 'cn'
import {
  ArrowRight,
  Database,
  KeyRound,
  Languages,
  Layers,
  Puzzle,
  ShieldCheck,
} from 'lucide-react'
import { useId, useState } from 'react'
import { useFormatter, useTranslations } from 'use-intl'

import {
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
  const labelId = useId()
  const filled = Math.max(2, Math.round((position / SLIDER_MAX) * CELLS.length))

  return (
    <div
      className="bg-muted dark:bg-card flex flex-col justify-between gap-8 rounded-3xl p-6 sm:p-8 lg:col-span-5"
      data-visual
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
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

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-muted-foreground text-sm">{t('cost')}</span>
          <span className="text-5xl font-semibold tracking-tight tabular-nums">
            {format.number(0, {
              currency: 'USD',
              maximumFractionDigits: 0,
              style: 'currency',
            })}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-pretty">{t('caption')}</p>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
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
        title={t('title')}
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
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed text-pretty">
          {t('canary')}
        </p>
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
