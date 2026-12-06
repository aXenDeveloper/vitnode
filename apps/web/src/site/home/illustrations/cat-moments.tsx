import type { PetState } from '@vitnode/core/components/pet/pet'

import { cn } from 'cn'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import type { Eyes } from '@/site/home/illustrations/tabby-poses'

import { HomePet } from '@/site/home/home-pet'
import { LyingTabby, PeekingTabby } from '@/site/home/illustrations/tabby-poses'
import { Eyebrow } from '@/site/marketing/shared'

/** Runs a list of timed steps and clears whatever is left when the component goes away. */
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

type LedgePhase = 'back' | 'climb' | 'fall' | 'gone' | 'lying' | 'paws' | 'slip'

/** How far below the block Tabby is still falling when it fades. */
const FALL_PAST = 150

/**
 * Tabby lying along the top edge of a block, tail hanging down. A nudge and it
 * slips, falls past the block, is gone for a moment, then its paws and head
 * come back over the edge and it lies down again. Put it inside a block with
 * `mk-cat-block`; it stands on that block's top edge.
 */
export const LedgePet = ({ className }: { className?: string }) => {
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
      [
        220,
        () => {
          setPhase('fall')
        },
      ],
      [
        860,
        () => {
          setPhase('gone')
        },
      ],
      [
        1500,
        () => {
          setPhase('paws')
        },
      ],
      [
        1560,
        () => {
          setPhase('climb')
        },
      ],
      [
        2700,
        () => {
          setPhase('back')
        },
      ],
      [
        3050,
        () => {
          setPhase('lying')
        },
      ],
    ])
  }

  return (
    <div
      className={cn('mk-cat-ledge', className)}
      ref={spot}
      style={{ '--mk-cat-drop': drop } as React.CSSProperties}
    >
      <button
        aria-label={t('nudge')}
        className="mk-cat mk-cat-ledge-lift"
        disabled={isBusy}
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

/**
 * Only Tabby's head and paws, looking over the top edge of a block. A click
 * and it ducks, then comes up at the next of `spots` (0 is the block's left
 * end, 1 its right). Put it inside a block with `mk-cat-block`.
 */
export const PeekPet = ({
  className,
  eyes = 'open',
  spots,
}: {
  className?: string
  eyes?: Eyes
  spots: readonly number[]
}) => {
  const t = useTranslations('site.home.pet')
  const [spot, setSpot] = useState(0)
  const [isDown, setIsDown] = useState(false)
  const play = useTimeline()

  const hide = () => {
    if (isDown) return

    setIsDown(true)
    play([
      [
        260,
        () => {
          setSpot((current) => (current + 1) % spots.length)
        },
      ],
      [
        420,
        () => {
          setIsDown(false)
        },
      ],
    ])
  }

  return (
    <div
      className={cn('mk-cat-peek', className)}
      data-down={isDown ? '' : undefined}
      style={{ '--mk-cat-at': spots[spot] } as React.CSSProperties}
    >
      <button
        aria-label={t('hide')}
        className="mk-cat-peek-head block w-full cursor-pointer"
        onClick={hide}
        type="button"
      >
        <PeekingTabby eyes={eyes} />
      </button>
    </div>
  )
}

const READER_WIDTH = 72
/** Where the magnifier sits across Tabby's drawing. */
const LENS_AT = 0.7
const STEP_MS = 680

/** Splits a heading into words, keeping which ones sat inside `<mark>`. */
const toWords = (title: string) =>
  title.split(/(<mark>.*?<\/mark>)/).flatMap((part) => {
    const isMarked = part.startsWith('<mark>')
    const text = isMarked ? part.slice(6, -7) : part

    return text
      .split(' ')
      .filter(Boolean)
      .map((word) => ({ isMarked, text: word }))
  })

/**
 * A centred headline that Tabby reads. Tabby walks along a line under it with
 * its magnifier, and the word above it lights up. Point at a word and Tabby
 * walks there; press Tabby and it reads the whole line. `burst` plays a pose
 * once, for the section to cheer with.
 */
export const ReaderHeadline = ({
  burst,
  eyebrow,
  id,
  title,
}: {
  burst?: { key: number; state: PetState }
  eyebrow: string
  id: string
  title: string
}) => {
  const t = useTranslations('site.home.pet')
  const words = toWords(title)
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([])
  const shelf = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const [x, setX] = useState(0)
  const [isWalking, setIsWalking] = useState(false)
  const atRef = useRef(0)
  const play = useTimeline()

  const xOf = (index: number) => {
    const word = wordRefs.current[index]
    const floor = shelf.current

    if (!word || !floor) return 0

    const middle =
      word.getBoundingClientRect().left -
      floor.getBoundingClientRect().left +
      word.offsetWidth / 2

    return Math.max(
      0,
      Math.min(
        floor.offsetWidth - READER_WIDTH,
        middle - READER_WIDTH * LENS_AT,
      ),
    )
  }

  // Stand under the current word once the layout is known, and again when it changes.
  useEffect(() => {
    const place = () => {
      setX(xOf(atRef.current))
    }
    const frame = requestAnimationFrame(place)

    window.addEventListener('resize', place)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', place)
    }
  }, [])

  const walkTo = (index: number) => {
    atRef.current = index
    setAt(index)
    setX(xOf(index))
    setIsWalking(true)
  }

  const goTo = (index: number) => {
    if (index === atRef.current) return

    walkTo(index)
    play([
      [
        540,
        () => {
          setIsWalking(false)
        },
      ],
    ])
  }

  const readAll = () => {
    play([
      ...words.map(
        (_, index) =>
          [
            index * STEP_MS,
            () => {
              walkTo(index)
            },
          ] as const,
      ),
      [
        words.length * STEP_MS,
        () => {
          setIsWalking(false)
        },
      ],
    ])
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <div className="flex w-full flex-col gap-3">
        <h2
          className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
          id={id}
        >
          {words.map((word, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- the words of one fixed sentence
            <span key={index}>
              <span
                className={cn('mk-cat-word', word.isMarked && 'mk-title-mark')}
                data-read={index === at ? '' : undefined}
                onPointerEnter={() => {
                  goTo(index)
                }}
                ref={(element) => {
                  wordRefs.current[index] = element
                }}
              >
                {word.text}
              </span>{' '}
            </span>
          ))}
        </h2>
        <div className="relative h-20 border-b" ref={shelf}>
          <div
            className="mk-cat-reader"
            data-walking={isWalking ? '' : undefined}
            style={{ '--mk-cat-x': `${x}px` } as React.CSSProperties}
          >
            <HomePet
              burst={burst}
              className="h-20 w-18"
              label={t('read')}
              onPress={readAll}
              state="searching"
            />
          </div>
        </div>
      </div>
    </div>
  )
}
