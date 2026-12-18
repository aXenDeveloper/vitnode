import { Pet, type PetState } from '@vitnode/core/components/pet/pet'
import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import { PauseIcon } from '@vitnode/core/icons/pause'
import { PlayIcon } from '@vitnode/core/icons/play'
import { type ReactNode, useState } from 'react'
import { useTranslations } from 'use-intl'

// Keep the landmarks in proportion at the edges. Only the distant horizon stretches.
export const Horizon = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden
    className="sp-horizon"
    preserveAspectRatio="none"
    viewBox="0 0 1600 380"
  >
    {children}
  </svg>
)

export const Edge = ({
  children,
  right = false,
  pet,
}: {
  children: ReactNode
  /** `action` names its button: the message `site.scenes.<action>`. */
  pet?: { action: string; state: PetState; x: number; y: number }
  right?: boolean
}) => {
  const t = useTranslations('site.scenes')
  const [active, setActive] = useState(false)
  return (
    <div className="sp-edge" data-active={active} data-right={right}>
      <svg aria-hidden viewBox="0 0 440 380">
        {children}
      </svg>
      {pet && (
        <button
          aria-label={t(pet.action)}
          aria-pressed={active}
          className="sp-scout"
          onClick={() => setActive(!active)}
          style={{
            left: `${(pet.x / 440) * 100}%`,
            top: `${(pet.y / 380) * 100}%`,
          }}
          type="button"
        >
          <Pet state={active ? 'celebrate' : pet.state} />
        </button>
      )}
    </div>
  )
}

export const Gulls = () => (
  <path
    className="sp-gulls"
    d="M0 10Q18 6 26 15 34 1 54 0 34 7 27 23 19 14 0 10M65 33Q77 31 84 38 90 30 101 29 92 33 84 44 79 37 65 33"
    fill="currentColor"
  />
)

export const Stars = () => (
  <g fill="#fff5c3">
    {Array.from({ length: 21 }, (_, i) => (
      <circle
        cx={15 + ((i * 179) % 401)}
        cy={38 + ((i * 83) % 185)}
        key={i}
        r={1 + (i % 3) * 0.55}
      />
    ))}
    <path d="M69 62l3 11 11 3-11 3-3 11-3-11-11-3 11-3zM370 136l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" />
  </g>
)

export const Backdrop = ({ children }: { children: ReactNode }) => {
  const t = useTranslations('site.home.hero')
  const [paused, setPaused] = useState(false)
  return (
    <div className="sp-land" data-paused={paused}>
      {children}
      <button
        aria-label={paused ? t('play_background') : t('pause_background')}
        className="sp-motion absolute grid size-11 cursor-pointer place-items-center rounded-full motion-reduce:hidden"
        onClick={() => setPaused(!paused)}
        type="button"
      >
        <span className="grid size-8 place-items-center rounded-full border bg-card/85 text-card-foreground shadow-sm sm:size-10">
          <ActionSwapIcon value={paused ? 'play' : 'pause'}>
            {paused ? (
              <PlayIcon aria-hidden className="size-4" />
            ) : (
              <PauseIcon aria-hidden className="size-4" />
            )}
          </ActionSwapIcon>
        </span>
      </button>
    </div>
  )
}

/** The scene fills the bottom of the first viewport and stays behind the actions. */
export const StoryHero = ({
  children,
  lead,
  scene,
  title,
}: {
  children: ReactNode
  lead: string
  scene: ReactNode
  title: readonly [string, string]
}) => (
  <section className="sp-story" id="hero">
    <div className="sp-stack sp-container">
      <h1 className="sp-h1">
        {title[0]} <span>{title[1]}</span>
      </h1>
      <p className="sp-lead">{lead}</p>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
        {children}
      </div>
    </div>
    {scene}
  </section>
)
