import { useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import type { Eyes } from '@/site/home/illustrations/tabby-poses'

import { LyingTabby, PeekingTabby } from '@/site/home/illustrations/tabby-poses'
import { useTimeline } from '@/site/home/use-timeline'

type LedgePhase = 'back' | 'climb' | 'fall' | 'gone' | 'lying' | 'paws' | 'slip'

/** How far below the block Tabby is still falling when it fades. */
const FALL_PAST = 150

/**
 * Tabby lying along the top edge of a block, tail hanging down. A nudge and it
 * slips, falls past the block, is gone for a moment, then its paws and head
 * come back over the edge and it lies down again. Put it inside a block with
 * `mk-cat-block`; it stands on that block's top edge.
 */
export const LedgePet = () => {
  const t = useTranslations('site.home.pet')
  const [phase, setPhase] = useState<LedgePhase>('lying')
  const [drop, setDrop] = useState('22rem')
  const spot = useRef<HTMLDivElement>(null)
  const play = useTimeline()
  const isBusy = phase !== 'lying'

  const eyes = (): Eyes => {
    if (phase === 'slip' || phase === 'fall') return 'wide'

    return phase === 'back' ? 'happy' : 'open'
  }

  const nudge = () => {
    if (isBusy) return

    const block = spot.current?.offsetParent

    setDrop(
      `${(block instanceof HTMLElement ? block.offsetHeight : 160) + FALL_PAST}px`,
    )
    setPhase('slip')
    play([
      [220, () => setPhase('fall')],
      [860, () => setPhase('gone')],
      [1500, () => setPhase('paws')],
      [1560, () => setPhase('climb')],
      [2700, () => setPhase('back')],
      [3050, () => setPhase('lying')],
    ])
  }

  return (
    <div
      className="mk-cat-ledge"
      ref={spot}
      style={{ '--mk-cat-drop': drop } as React.CSSProperties}
    >
      <button
        aria-disabled={isBusy}
        aria-label={t('nudge')}
        className="mk-cat mk-cat-ledge-lift"
        onClick={nudge}
        type="button"
      >
        <span className="mk-cat-ledge-body" data-phase={phase}>
          <LyingTabby eyes={eyes()} />
        </span>
      </button>
      {phase === 'paws' || phase === 'climb' ? (
        <div
          className="mk-cat-climb"
          data-up={phase === 'climb' ? '' : undefined}
        >
          <PeekingTabby eyes="wide" />
        </div>
      ) : null}
    </div>
  )
}
