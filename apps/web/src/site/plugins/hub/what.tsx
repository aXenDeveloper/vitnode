import { cn } from 'cn'
import { useState } from 'react'

import { MarketingSection, SectionHeading } from '@/site/marketing/shared'

import { WHAT, WHAT_PARTS } from './content'
import { HubWindow } from './hub-window'

const SCREENS = WHAT_PARTS.map(({ screen }) => screen)

/**
 * "What a plugin is": the three things a plugin brings, as a picker beside one
 * large window. Picking one cross-fades to its screen and glides the bright
 * region onto the place where it lives.
 */
export const HubWhat = () => {
  const [index, setIndex] = useState(0)
  const part = WHAT_PARTS[index] ?? WHAT_PARTS[0]

  if (!part) return null

  return (
    <div className="bg-muted/40 border-y">
      <MarketingSection labelledBy="parts-title">
        <SectionHeading
          align="center"
          eyebrow={WHAT.eyebrow}
          id="parts-title"
          title={WHAT.title}
        >
          {WHAT.lead}
        </SectionHeading>
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center lg:gap-10">
          <div
            aria-label="What comes with a plugin"
            className="flex flex-col gap-2 lg:col-span-4"
            role="group"
          >
            {WHAT_PARTS.map(({ text, title }, partIndex) => {
              const isActive = partIndex === index

              return (
                <button
                  aria-pressed={isActive}
                  className={cn(
                    'mk-hub-tab flex cursor-pointer touch-manipulation flex-col gap-1.5 rounded-2xl border p-4 text-start sm:p-5',
                    isActive
                      ? 'bg-card border-primary shadow-sm'
                      : 'hover:bg-card/60 border-transparent',
                  )}
                  key={title}
                  onClick={() => {
                    setIndex(partIndex)
                  }}
                  type="button"
                >
                  <span className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className={cn(
                        'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-primary/10 text-primary',
                      )}
                    >
                      {partIndex + 1}
                    </span>
                    <span className="text-lg font-semibold tracking-tight text-balance">
                      {title}
                    </span>
                  </span>
                  <span className="text-muted-foreground leading-relaxed text-pretty">
                    {text}
                  </span>
                </button>
              )
            })}
          </div>
          <HubWindow
            active={part.screen}
            chip={part.chip}
            className="order-first lg:order-none lg:col-span-8"
            screens={SCREENS}
            spot={part.spot}
          />
        </div>
      </MarketingSection>
    </div>
  )
}
