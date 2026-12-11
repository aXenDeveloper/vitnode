// Tabby in a delivery box, for "Build your own" on the /plugins hub. It is
// folded from the pet's own parts and colours in `@vitnode/core`.
import {
  AMBER,
  BLUE,
  CatMouth,
  DARK,
  DEEP,
  Ears,
  Facet,
  HappyEyes,
  HEART_PATH,
  ICE,
  LIT,
  LOW,
  MARK_PATH,
  NAVY,
  OpenEyes,
  OpenMouth,
  PINK,
  SHADE,
  SKY,
  WHITE,
} from '@vitnode/core/components/pet/parts'
import { PET_CSS } from '@vitnode/core/components/pet/styles'
import { cn } from 'cn'
import { useEffect, useId, useState } from 'react'

/** How long Tabby keeps a reaction before going back to what it was doing. */
const REACTION_MS = 2400

/** The paper shades of the box, from the side facing the light to the inside. */
const KRAFT_LIT = '#F8C768'
const KRAFT_LOW = '#E8A736'
const KRAFT_DARK = '#DE9A2B'

const PetStyle = () => (
  <style href="vitnode-pet" precedence="vitnode-pet">
    {PET_CSS}
  </style>
)

/** Tabby's head, in the pet's own coordinates (about 44 to 356 wide, 44 to 336 tall). */
const Head = ({
  eyes,
  isTwitching = true,
  mouth = <CatMouth />,
}: {
  eyes: React.ReactNode
  isTwitching?: boolean
  mouth?: React.ReactNode
}) => (
  <>
    <Ears twitch={isTwitching} />
    <Facet fill={SKY} points="160,128 200,128 200,236" />
    <Facet fill="#5B8AE6" points="200,128 240,128 200,236" />
    <Facet fill={LIT} points="62,176 160,128 200,236" />
    <Facet fill={BLUE} points="62,176 44,238 200,236" />
    <Facet fill={LOW} points="44,238 124,312 200,236" />
    <Facet fill={SHADE} points="338,176 240,128 200,236" />
    <Facet fill={DEEP} points="338,176 356,238 200,236" />
    <Facet fill={DARK} points="356,238 276,312 200,236" />
    <Facet fill={WHITE} points="200,236 124,312 200,336" />
    <Facet fill={ICE} points="200,236 276,312 200,336" />
    <Facet fill={BLUE} points="176,128 186,128 184,158" />
    <Facet fill={BLUE} points="195,128 205,128 200,168" />
    <Facet fill={BLUE} points="214,128 224,128 216,158" />
    {eyes}
    <path
      d="M68 254L112 260M76 280L114 274M332 254L288 260M324 280L286 274"
      opacity="0.5"
      stroke={WHITE}
      strokeLinecap="round"
      strokeWidth="3.5"
    />
    <polygon
      fill={PINK}
      points="189,262 211,262 200,275"
      stroke={PINK}
      strokeLinejoin="round"
      strokeWidth="2"
    />
    {mouth}
  </>
)

type BoxPose = 'cheer' | 'hidden' | 'love' | 'peek'

const BOX_CONFETTI = [
  { color: AMBER, delay: '0s', x: 52, y: 66 },
  { color: PINK, delay: '0.5s', x: 104, y: 32 },
  { color: BLUE, delay: '1.1s', x: 168, y: 12 },
  { color: SKY, delay: '0.3s', x: 232, y: 18 },
  { color: AMBER, delay: '0.8s', x: 294, y: 34 },
  { color: PINK, delay: '1.4s', x: 342, y: 68 },
] as const

const BOX_HEARTS = [
  { delay: '0s', x: 96, y: 62 },
  { delay: '0.9s', x: 306, y: 54 },
  { delay: '1.8s', x: 200, y: 26 },
] as const

/**
 * A delivery box with Tabby inside. `hidden` shows the tips of its ears,
 * `peek` its eyes over the rim, `love` most of its head and `cheer` all of it
 * with both arms up. The head is cut at the rim, so it rises out of the box.
 */
const BoxTabby = ({ pose }: { pose: BoxPose }) => {
  const clip = useId()
  const isHappy = pose === 'cheer' || pose === 'love'

  return (
    <>
      <PetStyle />
      <svg
        aria-hidden
        className="vitnode-pet block w-full overflow-visible"
        fill="none"
        viewBox="0 0 400 430"
      >
        <defs>
          <clipPath id={clip}>
            <rect height="400" width="480" x="-40" y="-150" />
          </clipPath>
        </defs>
        <polygon
          fill={NAVY}
          opacity="0.1"
          points="56,408 344,408 372,422 28,422"
        />
        <Facet fill={KRAFT_DARK} points="78,216 322,216 340,250 60,250" />

        <g clipPath={`url(#${clip})`}>
          <g className="mk-hub-box-head">
            <g transform="translate(60 0) scale(0.7)">
              <Head
                eyes={isHappy ? <HappyEyes /> : <OpenEyes dy={-4} />}
                mouth={pose === 'cheer' ? <OpenMouth /> : <CatMouth />}
              />
            </g>
          </g>
          <g className="mk-hub-box-arms">
            <g
              className="vn-pet-wave"
              style={{ transformOrigin: '94px 254px' }}
            >
              <Facet fill={LIT} points="80,258 108,250 92,156 66,166" />
              <Facet fill={WHITE} points="92,156 66,166 64,126" />
            </g>
            <g
              className="vn-pet-wave"
              style={{
                animationDelay: '-0.4s',
                transformOrigin: '306px 254px',
              }}
            >
              <Facet fill={DEEP} points="320,258 292,250 308,156 334,166" />
              <Facet fill={ICE} points="308,156 334,166 336,126" />
            </g>
          </g>
        </g>

        <g className="mk-hub-box-flap mk-hub-box-flap-l">
          <Facet fill={KRAFT_LIT} points="60,250 78,216 36,204 16,238" />
        </g>
        <g className="mk-hub-box-flap mk-hub-box-flap-r">
          <Facet fill={KRAFT_LOW} points="340,250 322,216 364,204 384,238" />
        </g>
        <Facet fill={AMBER} points="60,250 200,250 200,410 70,410" />
        <Facet fill={KRAFT_LOW} points="200,250 340,250 330,410 200,410" />
        <Facet fill={KRAFT_LIT} points="60,250 340,250 338,262 62,262" />
        <path
          d={MARK_PATH}
          fill={WHITE}
          fillRule="evenodd"
          opacity="0.92"
          transform="translate(162.5 294) scale(0.2)"
        />
        <Facet
          fill={WHITE}
          opacity={0.5}
          points="232,376 306,376 305,384 232,384"
        />
        <Facet
          fill={WHITE}
          opacity={0.3}
          points="232,390 286,390 285,397 232,397"
        />

        <g className="mk-hub-box-paws">
          <Facet fill={WHITE} points="104,242 142,242 138,266 108,266" />
          <Facet fill={ICE} points="258,242 296,242 292,266 262,266" />
        </g>

        <g
          className="mk-hub-box-extra"
          data-on={pose === 'cheer' ? '' : undefined}
        >
          {BOX_CONFETTI.map((piece) => (
            <path
              className="vn-pet-confetti"
              d={`M${piece.x} ${piece.y}l16 4l-10 12Z`}
              fill={piece.color}
              key={piece.x}
              style={{ animationDelay: piece.delay }}
            />
          ))}
        </g>
        <g
          className="mk-hub-box-extra"
          data-on={pose === 'love' ? '' : undefined}
        >
          {BOX_HEARTS.map((heart) => (
            <g
              key={heart.delay}
              transform={`translate(${heart.x} ${heart.y}) scale(1.5)`}
            >
              <path
                className="vn-pet-heart"
                d={HEART_PATH}
                fill={PINK}
                style={{ animationDelay: heart.delay }}
              />
            </g>
          ))}
        </g>
      </svg>
    </>
  )
}

/**
 * Tabby in a delivery box. It keeps its head down until `isNear`, then looks
 * over the rim. A new `burst` (a copied command) makes it jump up and cheer,
 * and a press pets it. On touch screens it looks over the rim all the time.
 */
export const BoxPet = ({
  burst,
  className,
  isNear,
}: {
  /** Raise it to make Tabby cheer once. */
  burst: number
  className?: string
  isNear: boolean
}) => {
  const [reaction, setReaction] = useState<null | { pose: 'cheer' | 'love' }>(
    null,
  )
  const [seenBurst, setSeenBurst] = useState(burst)
  const [hasFocus, setHasFocus] = useState(false)

  // A new burst arrives as a prop: take it over while rendering, not in an effect.
  if (burst !== seenBurst) {
    setSeenBurst(burst)
    setReaction({ pose: 'cheer' })
  }

  useEffect(() => {
    if (!reaction) return

    const timer = window.setTimeout(() => {
      setReaction(null)
    }, REACTION_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [reaction])

  const pose: BoxPose =
    reaction?.pose ?? (isNear || hasFocus ? 'peek' : 'hidden')

  return (
    <button
      aria-label="Pet Tabby, the VitNode cat"
      className={cn('mk-hub-box rounded-2xl', className)}
      data-pose={pose}
      onBlur={() => {
        setHasFocus(false)
      }}
      onClick={() => {
        setReaction({ pose: 'love' })
      }}
      onFocus={(event) => {
        setHasFocus(event.target.matches(':focus-visible'))
      }}
      type="button"
    >
      <BoxTabby pose={pose} />
    </button>
  )
}
