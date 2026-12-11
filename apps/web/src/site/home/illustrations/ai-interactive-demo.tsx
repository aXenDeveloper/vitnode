import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  Check,
  ClipboardCheck,
  Languages,
  RotateCcw,
  Sparkles,
  WandSparkles,
} from 'lucide-react'
import { useState } from 'react'

import type { AiFeatureKey } from '@/site/home/ai-features'

export type InteractiveAiKey = 'actions' | 'review' | 'translate' | 'write'

export const isInteractiveAiKey = (
  key: AiFeatureKey,
): key is InteractiveAiKey =>
  key === 'write' ||
  key === 'translate' ||
  key === 'review' ||
  key === 'actions'

export interface AiChargeEvent {
  cost: number
  label: string
}

const WRITE_VARIANTS = {
  clarify: {
    cost: 0.002,
    label: 'Fix & clarify',
    text: 'After updating to v2.4, my local build fails on migration #12. Could someone point me to the updated config?',
  },
  original: {
    cost: 0,
    label: 'Original',
    text: 'Honestly this update completely broke my setup and nobody tested it!! Fix this ASAP.',
  },
  shorten: {
    cost: 0.001,
    label: 'Shorten',
    text: 'v2.4 broke my local setup — any workaround while this is being fixed?',
  },
  soften: {
    cost: 0.002,
    label: 'Soften tone',
    text: 'Hey team — after updating I ran into a setup snag. Happy to share logs if you can help me get unstuck!',
  },
} as const

type WriteVariant = keyof typeof WRITE_VARIANTS

const QuickAskDemo = ({
  isPaused,
  onCharge,
}: {
  isPaused: boolean
  onCharge: (event: AiChargeEvent) => void
}) => {
  const [variant, setVariant] = useState<WriteVariant>('original')

  const pick = (next: Exclude<WriteVariant, 'original'>) => {
    if (isPaused) return

    setVariant(next)
    onCharge({
      cost: WRITE_VARIANTS[next].cost,
      label: `Quick Ask · -$${WRITE_VARIANTS[next].cost.toFixed(3)}`,
    })
  }

  return (
    <div className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs font-medium">
            Selected reply in editor
          </span>
          {variant !== 'original' ? (
            <button
              className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1 text-xs underline-offset-4 hover:underline"
              onClick={() => {
                setVariant('original')
              }}
              type="button"
            >
              <RotateCcw aria-hidden className="size-3" />
              Reset
            </button>
          ) : null}
        </div>

        <div className="bg-card/80 border-primary/40 rounded-xl border p-4 text-sm leading-relaxed sm:text-base">
          <span
            className={cn(
              'rounded px-1 py-0.5 transition-colors',
              variant === 'original'
                ? 'bg-primary/20 text-foreground'
                : 'bg-emerald-500/15 text-foreground',
            )}
          >
            {WRITE_VARIANTS[variant].text}
          </span>
        </div>

        <div className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3">
          <span className="text-primary me-1 inline-flex items-center gap-1.5 text-xs font-semibold">
            <WandSparkles aria-hidden className="size-3.5" />
            Quick Ask:
          </span>
          {(['soften', 'shorten', 'clarify'] as const).map((key) => {
            const active = variant === key

            return (
              <Button
                aria-pressed={active}
                disabled={isPaused}
                key={key}
                onClick={() => {
                  pick(key)
                }}
                size="sm"
                variant={active ? 'default' : 'outline'}
              >
                <Sparkles aria-hidden />
                {WRITE_VARIANTS[key].label}
              </Button>
            )
          })}
        </div>
      </div>

      <p className="text-muted-foreground text-xs leading-relaxed">
        Try clicking an action above — watch the live monthly budget bar track
        each micro-cent, or drag the tank to $0 to pause AI safely.
      </p>
    </div>
  )
}

const TRANSLATIONS = {
  de: {
    label: 'Deutsch',
    text: 'Das Wochenend-Treffen war großartig. Danke an alle, die da waren und ihre Rezepte geteilt haben!',
  },
  en: {
    label: 'English',
    text: 'The weekend meetup was amazing. Thanks to everyone who came and shared their recipes!',
  },
  ja: {
    label: '日本語 (Original)',
    text: '週末のミートアップ、最高でした。来てくれたみんな、レシピをシェアしてくれてありがとう！',
  },
  pl: {
    label: 'Polski',
    text: 'Weekendowy meetup był świetny. Dzięki wszystkim, którzy wpadli i podzielili się przepisami!',
  },
} as const

type TranslateLocale = keyof typeof TRANSLATIONS

const TranslateDemo = ({
  isPaused,
  onCharge,
}: {
  isPaused: boolean
  onCharge: (event: AiChargeEvent) => void
}) => {
  const [locale, setLocale] = useState<TranslateLocale>('ja')
  const [cached, setCached] = useState<Record<TranslateLocale, boolean>>({
    de: false,
    en: false,
    ja: true,
    pl: false,
  })
  const [lastStatus, setLastStatus] = useState<string>(
    'Pick a language — first click translates, repeat clicks cost $0.000.',
  )

  const selectLocale = (next: TranslateLocale) => {
    if (next === 'ja') {
      setLocale('ja')
      setLastStatus('Showing original Japanese post · $0.000')

      return
    }

    if (cached[next]) {
      setLocale(next)
      setLastStatus(`Served ${TRANSLATIONS[next].label} from cache · $0.000`)
      onCharge({ cost: 0, label: 'Cached · $0.000' })

      return
    }

    if (isPaused) return

    setLocale(next)
    setCached((prev) => ({ ...prev, [next]: true }))
    setLastStatus(
      `Translated to ${TRANSLATIONS[next].label} once & cached · -$0.002`,
    )
    onCharge({
      cost: 0.002,
      label: `Translated (${next.toUpperCase()}) · -$0.002`,
    })
  }

  return (
    <div className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6">
      <div className="flex flex-col gap-3">
        <div
          aria-label="Read post in"
          className="flex flex-wrap gap-2"
          role="group"
        >
          {(['ja', 'en', 'pl', 'de'] as const).map((code) => {
            const isSelected = locale === code
            const isCached = cached[code]

            return (
              <Button
                aria-pressed={isSelected}
                disabled={isPaused && !isCached}
                key={code}
                onClick={() => {
                  selectLocale(code)
                }}
                size="sm"
                variant={isSelected ? 'default' : 'outline'}
              >
                <Languages aria-hidden />
                {TRANSLATIONS[code].label}
                {code !== 'ja' && isCached ? (
                  <Badge className="ms-1 text-[10px]" variant="secondary">
                    Cached
                  </Badge>
                ) : null}
              </Button>
            )
          })}
        </div>

        <div className="bg-card flex flex-col gap-2.5 rounded-xl border p-4">
          <div className="flex items-center gap-2">
            <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-full text-xs font-semibold">
              Y
            </span>
            <span className="text-sm font-semibold">Yuki</span>
            <span className="text-muted-foreground text-xs">2 hours ago</span>
          </div>
          <p className="text-sm leading-relaxed sm:text-base" lang={locale}>
            {TRANSLATIONS[locale].text}
          </p>
        </div>
      </div>

      <p className="text-primary flex items-center gap-2 text-xs font-medium">
        <Sparkles aria-hidden className="size-3.5 shrink-0" />
        {lastStatus}
      </p>
    </div>
  )
}

const REVIEW_FIXES = [
  {
    before: 'Set up the app and configure things.',
    after:
      'Run `bun create vitnode-app@canary` and connect your PostgreSQL URL.',
    id: 'clarity',
    kind: 'Clarity',
    note: 'Name the exact command instead of “configure things”.',
  },
  {
    before: 'Plugins can be installed later.',
    after:
      'Install @vitnode/forum or @vitnode/blog in two minutes without changing member logins.',
    id: 'specific',
    kind: 'Completeness',
    note: 'Mention the official plugins and shared login benefit.',
  },
] as const

const ReviewDemo = ({
  isPaused,
  onCharge,
}: {
  isPaused: boolean
  onCharge: (event: AiChargeEvent) => void
}) => {
  const [applied, setApplied] = useState<Partial<Record<string, boolean>>>({})

  const applyFix = (id: string) => {
    if (isPaused || applied[id]) return

    setApplied((prev) => ({ ...prev, [id]: true }))
    onCharge({ cost: 0.002, label: 'Article review · -$0.002' })
  }

  return (
    <div className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="bg-card flex flex-col gap-2.5 rounded-xl border p-4">
          <span className="text-muted-foreground text-xs font-medium">
            Draft preview
          </span>
          <div className="flex flex-col gap-2 text-xs leading-relaxed sm:text-sm">
            {REVIEW_FIXES.map((item) => (
              <p
                className={cn(
                  'rounded-md px-2 py-1 transition-colors',
                  applied[item.id]
                    ? 'bg-emerald-500/15 text-foreground'
                    : 'bg-muted/60 text-muted-foreground',
                )}
                key={item.id}
              >
                {applied[item.id] ? item.after : item.before}
              </p>
            ))}
          </div>
        </div>

        <div className="bg-card flex flex-col gap-2.5 rounded-xl border p-4">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <ClipboardCheck aria-hidden className="text-primary size-3.5" />
            AI Review suggestions
          </span>
          <ul className="flex flex-col gap-2">
            {REVIEW_FIXES.map((item) => {
              const isDone = applied[item.id] === true

              return (
                <li
                  className="bg-background/70 flex flex-col gap-1.5 rounded-lg border p-2.5"
                  key={item.id}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={isDone ? 'success' : 'secondary'}>
                      {item.kind}
                    </Badge>
                    <Button
                      disabled={isPaused || isDone}
                      onClick={() => {
                        applyFix(item.id)
                      }}
                      size="sm"
                      variant={isDone ? 'ghost' : 'outline'}
                    >
                      {isDone ? (
                        <Check aria-hidden />
                      ) : (
                        <Sparkles aria-hidden />
                      )}
                      {isDone ? 'Applied' : 'Apply fix'}
                    </Button>
                  </div>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {item.note}
                  </p>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <p className="text-muted-foreground text-xs leading-relaxed">
        Nothing changes until an editor accepts a suggestion.
      </p>
    </div>
  )
}

const AI_ACTION_ROWS = [
  {
    id: 'quick-ask',
    model: 'gpt-4.1-mini',
    name: 'Quick Ask in editor',
    plugin: 'Core',
  },
  {
    id: 'translate',
    model: 'gemini-2.5-flash',
    name: 'Auto-translate topics & replies',
    plugin: 'Forum',
  },
  {
    id: 'review',
    model: 'claude-sonnet',
    name: 'Review article before publishing',
    plugin: 'Blog',
  },
  {
    id: 'alt',
    model: 'gpt-4.1-mini',
    name: 'Generate image alt text',
    plugin: 'Core',
  },
] as const

const ActionsDemo = ({ isPaused }: { isPaused: boolean }) => {
  const [enabled, setEnabled] = useState<Partial<Record<string, boolean>>>({
    alt: true,
    'quick-ask': true,
    review: true,
    translate: true,
  })

  return (
    <div className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6">
      <ul className="flex flex-col gap-2">
        {AI_ACTION_ROWS.map((row) => {
          const isOn = enabled[row.id] === true && !isPaused

          return (
            <li
              className="bg-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
              key={row.id}
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm font-medium">{row.name}</span>
                <span className="text-muted-foreground flex items-center gap-2 font-mono text-xs">
                  <span>{row.plugin}</span>
                  <span>·</span>
                  <span>{row.model}</span>
                </span>
              </div>
              <button
                aria-label={`Toggle ${row.name}`}
                aria-pressed={isOn}
                className={cn(
                  'mk-press inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  isOn ? 'bg-primary justify-end' : 'bg-muted justify-start',
                )}
                disabled={isPaused}
                onClick={() => {
                  setEnabled((prev) => ({ ...prev, [row.id]: !prev[row.id] }))
                }}
                type="button"
              >
                <span className="bg-background size-5 rounded-full shadow-xs" />
              </button>
            </li>
          )
        })}
      </ul>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Every plugin registers its AI actions here — each with its own model,
        role limits and kill switch.
      </p>
    </div>
  )
}

export const AiInteractiveDemo = ({
  activeKey,
  isPaused,
  onCharge,
}: {
  activeKey: InteractiveAiKey
  isPaused: boolean
  onCharge: (event: AiChargeEvent) => void
}) => {
  switch (activeKey) {
    case 'actions':
      return <ActionsDemo isPaused={isPaused} />
    case 'review':
      return <ReviewDemo isPaused={isPaused} onCharge={onCharge} />
    case 'translate':
      return <TranslateDemo isPaused={isPaused} onCharge={onCharge} />
    case 'write':
      return <QuickAskDemo isPaused={isPaused} onCharge={onCharge} />
  }
}
