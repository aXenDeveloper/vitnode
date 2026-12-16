import type { PetState } from '@vitnode/core/components/pet/pet'

import {
  BLUE,
  Facet,
  ICE,
  OpenEyes,
  OpenMouth,
  Tabby,
  Tail,
  WHITE,
} from '@vitnode/core/components/pet/parts'
import { PET_CSS } from '@vitnode/core/components/pet/styles'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'

const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace'

/** The note starts with a few reactions on it, the way a topic people read does. */
const START = 14

/**
 * A reaction for the pet: petting plays `love`, and a new `celebrateKey` (the
 * command was copied) plays `celebrate`. Both go through one counter, so the
 * newest one wins.
 */
const useReactions = (celebrateKey: number) => {
  const [burst, setBurst] = useState<{ key: number; state: PetState }>({
    key: 0,
    state: 'love',
  })
  const [seen, setSeen] = useState(celebrateKey)

  // A new copy arrives as a prop: take it over while rendering, not in an effect.
  if (celebrateKey !== seen) {
    setSeen(celebrateKey)
    setBurst((current) => ({ key: current.key + 1, state: 'celebrate' }))
  }

  return {
    burst,
    pet: () => {
      setBurst((current) => ({ key: current.key + 1, state: 'love' }))
    },
  }
}

/** Tabby sitting with one paw up, looking at the note above its ear. */
const PointingTabby = () => (
  <>
    <style href="vitnode-pet" precedence="vitnode-pet">
      {PET_CSS}
    </style>
    <svg
      aria-hidden
      className="vitnode-pet size-full overflow-visible"
      fill="none"
      viewBox="0 0 400 460"
    >
      <Tabby
        arms={
          <g transform="translate(400 0) scale(-1 1)">
            <Facet fill={BLUE} points="104,392 128,372 78,292 54,312" />
            <Facet fill={ICE} points="78,292 54,312 40,266" />
          </g>
        }
        eyes={<OpenEyes dx={5} dy={-7} />}
        mouth={<OpenMouth />}
        tail={<Tail rest={58} />}
      />
    </svg>
  </>
)

/**
 * The forum's cat: Tabby gives reactions. Its note holds a count, the way a
 * topic holds its points: every press adds one and plays `love`. Copying the
 * command plays `celebrate`. The note stays up through every pose.
 */
export const ReactorPet = ({
  celebrateKey,
  className,
}: {
  celebrateKey: number
  /** Size it here; keep roughly 7:8, for example `h-40 w-35`. */
  className?: string
}) => {
  const t = useTranslations('site.plugins.page.pets')
  const reactions = useReactions(celebrateKey)
  const [count, setCount] = useState(START)

  return (
    <div className={cn('relative', className)}>
      <HomePet
        burst={reactions.burst}
        className="size-full"
        label={t('react')}
        onPress={() => {
          setCount((value) => value + 1)
          reactions.pet()
        }}
        rest={<PointingTabby />}
        state="idle"
      />
      {/* The note shares the pet's drawing size, so it sits by the ear at any scale. */}
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
        fill="none"
        viewBox="0 0 400 460"
      >
        <path
          d="M296 -26H412V30H354L339 47L341 30H296Z"
          fill={WHITE}
          stroke={BLUE}
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <path
          d="M315 3L327 -10L339 3M327 -9V15"
          stroke={BLUE}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="5"
        />
        <text
          className="mk-plugin-count"
          fill={BLUE}
          fontFamily={MONO}
          fontSize="30"
          fontWeight="700"
          key={count}
          textAnchor="middle"
          x="374"
          y="13"
        >
          {count}
        </text>
      </svg>
      <span aria-live="polite" className="sr-only">
        {count === START ? '' : t('reactions', { count })}
      </span>
    </div>
  )
}
