import { cn } from 'cn'
import { ClipboardCheck, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useState } from 'react'

import type { Screen } from '@/site/marketing/screens'

import { AI_FEATURES } from '@/site/home/ai-features'
import { ScreenShot } from '@/site/marketing/screen-frame'
import { Eyebrow, MarketingSection } from '@/site/marketing/shared'

import type { AiScreen } from './content'

import { WindowBar } from './admin-sidebar'
import { segmentClass } from './commands'
import { AI, AI_POINTS, AI_SCREENS } from './content'
import { IconTile } from './icon-tile'

/** The line on a plugin card that says what the plugin does with AI. */
export const AiLine = ({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) => (
  <p
    className={cn(
      'text-muted-foreground flex items-start gap-2 text-sm leading-relaxed',
      className,
    )}
  >
    <Sparkles aria-hidden className="text-primary mt-1 size-4 shrink-0" />
    <span>
      <span className="text-foreground font-medium">With AI:</span> {children}
    </span>
  </p>
)

const AiPoints = () => (
  <ul className="grid gap-6">
    {AI_POINTS.map(({ Icon, text, title }) => (
      <li className="flex items-start gap-4" key={title}>
        <IconTile Icon={Icon} tone="solid" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {text}
          </p>
        </div>
      </li>
    ))}
  </ul>
)

const SCREEN_ICONS = {
  actions: SlidersHorizontal,
  review: ClipboardCheck,
} as const

/** An AI capture as a marketing screen; the captures exist in the dark theme only. */
const aiScreen = ({ alt, key, label }: AiScreen): Screen => {
  const feature = AI_FEATURES.find((entry) => entry.key === key)

  if (!feature) throw new Error(`Unknown AI feature: ${key}`)

  const image = { large: feature.window.large, small: feature.window.small }

  return {
    alt,
    dark: image,
    light: image,
    title: label,
    url: feature.window.url,
  }
}

const SCREENS = AI_SCREENS.map((entry) => ({
  ...entry,
  screen: aiScreen(entry),
}))

/**
 * One browser window with a whole screen of the blog's AI features, and the
 * switch between them. The screens share one cell, so the window never moves.
 */
const AiWindow = () => {
  const [active, setActive] = useState(SCREENS[0]?.key ?? 'review')
  const current = SCREENS.find(({ key }) => key === active) ?? SCREENS[0]

  if (!current) return null

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        aria-label="AI screens of the blog plugin"
        className="bg-muted flex w-fit max-w-full flex-wrap gap-0.5 rounded-xl p-1"
        role="group"
      >
        {SCREENS.map(({ key, label }) => {
          const Icon = SCREEN_ICONS[key]

          return (
            <button
              aria-pressed={key === active}
              className={segmentClass(key === active)}
              key={key}
              onClick={() => {
                setActive(key)
              }}
              type="button"
            >
              <Icon aria-hidden />
              {label}
            </button>
          )
        })}
      </div>
      <div className="bg-card min-w-0 overflow-hidden rounded-2xl border shadow-xl">
        <WindowBar>{current.screen.url}</WindowBar>
        <div className="grid">
          {SCREENS.map(({ key, screen }) => (
            <div
              aria-hidden={key !== active}
              className="mk-swap"
              data-active={key === active ? '' : undefined}
              key={key}
            >
              <ScreenShot screen={screen} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * "AI, included", as a dark band split in two: a window with the blog's AI
 * screens on the left, the words on the right.
 */
export const HubAi = () => (
  <div className="dark bg-background text-foreground border-y">
    <MarketingSection
      className="lg:grid lg:grid-cols-12 lg:items-center lg:gap-12"
      id="ai"
      labelledBy="ai-title"
    >
      <div className="flex min-w-0 flex-col gap-8 lg:col-span-5 lg:col-start-8 lg:row-start-1">
        <div className="flex flex-col items-start gap-4">
          <Eyebrow>{AI.eyebrow}</Eyebrow>
          <h2
            className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
            id="ai-title"
          >
            {AI.title}
          </h2>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {AI.lead}
          </p>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {AI.more}
          </p>
        </div>
        <AiPoints />
      </div>

      <div className="min-w-0 lg:col-span-7 lg:col-start-1 lg:row-start-1">
        <AiWindow />
      </div>
    </MarketingSection>
  </div>
)
