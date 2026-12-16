import {
  Facet,
  HappyEyes,
  ICE,
  LIT,
  OpenEyes,
  SKY,
  Tabby,
  WHITE,
} from '@vitnode/core/components/pet/parts'
import { PET_CSS } from '@vitnode/core/components/pet/styles'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import type { FragmentCut } from '@/site/marketing/fragment'

import { HomePet } from '@/site/home/home-pet'
import { Fragment } from '@/site/marketing/fragment'

type CatPhase = 'fresh' | 'idle' | 'swat' | 'watch'
type BallPhase = 'fall' | 'fresh' | 'gone' | 'rest'

/** How far below the block the draft is still falling when it fades. */
const FALL_PAST = 150

/** Runs a list of timed steps and clears whatever is left on unmount. */
const useTimeline = () => {
  const timers = useRef<number[]>([])

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer)
    },
    [],
  )

  return (steps: readonly (readonly [number, () => void])[]) => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = steps.map(([delay, run]) => window.setTimeout(run, delay))
  }
}

const KNOCK_EYES: Record<CatPhase, React.ReactNode> = {
  fresh: <HappyEyes />,
  idle: <OpenEyes dx={-8} dy={7} />,
  swat: <OpenEyes dx={-8} dy={7} />,
  watch: <OpenEyes dx={-6} dy={10} wide />,
}

/** Tabby on the edge, folded from the pet's own parts, with a paw ready to swat. */
const KnockTabby = ({ phase }: { phase: CatPhase }) => (
  <>
    <style href="vitnode-pet" precedence="vitnode-pet">
      {PET_CSS}
    </style>
    <svg
      aria-hidden
      className="vitnode-pet block size-full overflow-visible"
      fill="none"
      viewBox="0 0 400 460"
    >
      <Tabby
        arms={
          <g
            className="mk-plugin-knock-arm"
            data-phase={phase}
            style={{ transformOrigin: '118px 384px' }}
          >
            <Facet fill={LIT} points="110,372 126,396 24,424 18,402" />
            <Facet fill={WHITE} points="18,402 24,424 -6,418" />
          </g>
        }
        eyes={KNOCK_EYES[phase]}
        headTransform={
          phase === 'watch' ? 'translate(-4 10) rotate(-7 200 330)' : undefined
        }
      />
    </svg>
  </>
)

/** A draft that did not make it: a ball of crumpled paper. */
const PaperBall = () => (
  <svg
    aria-hidden
    className="block size-full overflow-visible"
    fill="none"
    viewBox="-32 -32 64 64"
  >
    <Facet fill={WHITE} points="-28,-8 -14,-28 10,-30 -2,2" />
    <Facet fill={ICE} points="10,-30 28,-12 30,10 -2,2" />
    <Facet fill={SKY} opacity={0.55} points="30,10 14,28 -10,30 -2,2" />
    <Facet fill={ICE} points="-10,30 -28,14 -28,-8 -2,2" />
    <path
      d="M-14 -28L-2 2L14 28M-28 14L-2 2L28 -12"
      opacity="0.5"
      stroke={SKY}
      strokeLinecap="round"
      strokeWidth="2"
    />
  </svg>
)

/**
 * Tabby sits on the top edge of its block with a crumpled draft beside it. A
 * press and it swats the draft off the edge, watches it fall, and a new one
 * lands. Copying the command makes it cheer. It stands on the top edge of its
 * nearest positioned ancestor.
 */
const KnockPet = ({ copies }: { copies: number }) => {
  const t = useTranslations('site.plugins.page.pets')
  const [cat, setCat] = useState<CatPhase>('idle')
  const [ball, setBall] = useState<BallPhase>('rest')
  const [drop, setDrop] = useState('14rem')
  const spot = useRef<HTMLDivElement>(null)
  const play = useTimeline()

  const knock = () => {
    if (cat !== 'idle') return

    const block = spot.current?.offsetParent

    setDrop(
      `${(block instanceof HTMLElement ? block.offsetHeight : 64) + FALL_PAST}px`,
    )
    setCat('swat')
    play([
      [
        150,
        () => {
          setBall('fall')
        },
      ],
      [
        330,
        () => {
          setCat('watch')
        },
      ],
      [
        980,
        () => {
          setBall('gone')
        },
      ],
      [
        1500,
        () => {
          setBall('fresh')
          setCat('fresh')
        },
      ],
      [
        2050,
        () => {
          setBall('rest')
          setCat('idle')
        },
      ],
    ])
  }

  return (
    <div
      className="mk-plugin-knock"
      ref={spot}
      style={{ '--mk-plugin-drop': drop } as React.CSSProperties}
    >
      <span aria-hidden className="mk-plugin-knock-ball" data-phase={ball}>
        <PaperBall />
      </span>
      <HomePet
        burst={{ key: copies, state: 'celebrate' }}
        className="mk-plugin-knock-cat"
        label={t('knock')}
        onPress={knock}
        rest={<KnockTabby phase={cat} />}
        state="idle"
      />
    </div>
  )
}

/**
 * The blog's cat: Tabby sits on the editor's own Save as draft and Publish
 * buttons, a real fragment, and swats a crumpled draft off them.
 */
export const KnockOnButtons = ({
  copies,
  cut,
}: {
  copies: number
  cut: FragmentCut
}) => (
  <div className="relative w-full max-w-sm pt-44">
    <div className="relative">
      <Fragment cut={cut} depth={2} />
      <KnockPet copies={copies} />
    </div>
  </div>
)
