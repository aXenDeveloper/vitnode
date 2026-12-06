import type { PetState } from '@vitnode/core/components/pet/pet'

import {
  AMBER,
  BLUE,
  DARK,
  DEEP,
  Facet,
  hexagon,
  ICE,
  LIT,
  MARK_PATH,
  NAVY,
  OpenMouth,
  SKY,
  Tabby,
  WHITE,
} from '@vitnode/core/components/pet/parts'
import { PET_CSS } from '@vitnode/core/components/pet/styles'
import { cn } from 'cn'

import { HomePet } from '@/site/home/home-pet'
import { staggerStyle } from '@/site/marketing/shared'

/** A four-point star, drawn around its own centre. */
const STAR = 'M0 -9L2.2 -2.2L9 0L2.2 2.2L0 9L-2.2 2.2L-9 0L-2.2 -2.2Z'

const STARS = [
  { size: 1.4, x: 196, y: 26 },
  { size: 0.9, x: 22, y: 206 },
  { size: 1.1, x: 372, y: 214 },
  { size: 0.8, x: 62, y: 330 },
  { size: 1.3, x: 338, y: 352 },
  { size: 0.7, x: 250, y: 388 },
] as const

/**
 * Tabby holding the VitNode app: a small window with the VitNode mark, held in
 * both paws. Built from the pet's own parts, in the pet's own drawing size, so
 * it sits in the same box as every other pose.
 */
const TabbyWithApp = () => (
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
        chest={false}
        front={
          <>
            <Facet
              fill={NAVY}
              opacity={0.25}
              points="110,348 290,348 296,452 104,452"
            />
            <Facet fill={WHITE} points="114,340 200,340 200,446 108,446" />
            <Facet fill={ICE} points="200,340 286,340 292,446 200,446" />
            <Facet fill={BLUE} points="114,340 286,340 287,360 113,360" />
            <circle cx="128" cy="350" fill={WHITE} r="3.5" />
            <circle cx="140" cy="350" fill={WHITE} opacity="0.7" r="3.5" />
            <circle cx="152" cy="350" fill={WHITE} opacity="0.45" r="3.5" />
            <path
              d={MARK_PATH}
              fill={BLUE}
              fillRule="evenodd"
              transform="translate(168 356) scale(0.17)"
            />
            <Facet fill={SKY} points="150,414 250,414 250,421 150,421" />
            <Facet
              fill={SKY}
              opacity={0.5}
              points="166,428 234,428 234,434 166,434"
            />
            {/* A paw on each side of the window. */}
            <Facet fill={LIT} points="92,418 104,390 124,386 120,416" />
            <Facet fill={WHITE} points="104,390 128,382 132,408 108,416" />
            <Facet fill={DEEP} points="308,418 296,390 276,386 280,416" />
            <Facet fill={ICE} points="296,390 272,382 268,408 292,416" />
          </>
        }
        mouth={<OpenMouth />}
      />
    </svg>
  </>
)

/**
 * Tabby's ship, folded from the same paper. It hovers behind Tabby with its
 * engine lit; `isBoosting` makes the flame burn longer.
 */
const Starship = () => (
  <g className="mk-anim-space-ship">
    <g transform="translate(92 104) rotate(-38) scale(0.92)">
      <g className="mk-space-flame mk-anim-space-flame">
        <Facet fill={AMBER} points="-11,54 11,54 0,96" />
        <Facet fill={WHITE} opacity={0.85} points="-5,54 5,54 0,74" />
      </g>
      <Facet fill={BLUE} points="-22,6 -48,52 -22,42" />
      <Facet fill={DARK} points="22,6 48,52 22,42" />
      <Facet fill={NAVY} points="-15,42 15,42 11,55 -11,55" />
      <Facet fill={WHITE} points="0,-92 -22,-40 0,-40" />
      <Facet fill={ICE} points="0,-92 22,-40 0,-40" />
      <Facet fill={WHITE} points="-22,-40 0,-40 0,42 -22,42" />
      <Facet fill={ICE} points="0,-40 22,-40 22,42 0,42" />
      <Facet fill={BLUE} points="-22,16 22,16 22,26 -22,26" />
      <polygon fill={NAVY} points={hexagon(0, -14, 12)} />
      <polygon fill={SKY} points={hexagon(0, -14, 7.5)} />
    </g>
  </g>
)

/**
 * Tabby on a spacewalk, for the blue field of the final call to action. A
 * glass helmet, the VitNode app in its paws, its ship hovering behind on a
 * tether, a ringed planet and a few stars. Tabby is blue and the field is
 * blue, so a soft light stands behind it. It reacts like every pet on the
 * page: `burst` plays a pose once and a click pets it; between reactions it
 * holds the app again.
 */
export const SpacePet = ({
  burst,
  className,
  isBoosting = false,
}: {
  burst?: { key: number; state: PetState }
  /** Size the square scene here, for example `w-80`. */
  className?: string
  /** The ship's engine burns longer, for the moment the visitor is about to start. */
  isBoosting?: boolean
}) => (
  <div
    className={cn('relative aspect-square select-none', className)}
    data-boosting={isBoosting ? '' : undefined}
  >
    <span aria-hidden className="mk-space-light absolute inset-0" />

    <svg
      aria-hidden
      className="absolute inset-0 size-full overflow-visible"
      fill="none"
      viewBox="0 0 400 400"
    >
      {/* A small ringed planet, far away. */}
      <g className="mk-anim-space-planet">
        <ellipse
          cx="346"
          cy="64"
          rx="36"
          ry="9"
          stroke="white"
          strokeOpacity="0.45"
          strokeWidth="3"
          transform="rotate(-18 346 64)"
        />
        <circle cx="346" cy="64" fill="#DCE8FF" r="19" />
        <path
          d="M332 55C338 52 351 52 360 56M330 66C340 71 354 71 363 66"
          stroke="#6C9BF2"
          strokeLinecap="round"
          strokeOpacity="0.7"
          strokeWidth="2.5"
        />
        <path
          d="M312 75C322 81 360 73 380 55"
          stroke="white"
          strokeLinecap="round"
          strokeOpacity="0.8"
          strokeWidth="3"
        />
      </g>
      {STARS.map(({ size, x, y }, index) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${size})`}>
          <path
            className="mk-space-star mk-anim-space-star"
            d={STAR}
            fill="white"
            style={staggerStyle(index)}
          />
        </g>
      ))}
      {/* The tether from the ship to Tabby. */}
      <path
        d="M112 150C84 226 108 292 170 300"
        stroke="white"
        strokeDasharray="2 9"
        strokeLinecap="round"
        strokeOpacity="0.7"
        strokeWidth="3"
      />
      <Starship />
    </svg>

    <div className="mk-space-pet mk-anim-space-float absolute">
      <HomePet
        burst={burst}
        className="size-full"
        rest={<TabbyWithApp />}
        state="idle"
      />
      {/* The helmet shares the pet's own drawing size, so it sits on the head at any scale. */}
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
        fill="none"
        viewBox="0 0 400 460"
      >
        <circle
          cx="200"
          cy="184"
          fill="white"
          fillOpacity="0.1"
          r="174"
          stroke="white"
          strokeOpacity="0.8"
          strokeWidth="6"
        />
        <path
          d="M78 124A142 142 0 0 1 154 46"
          stroke="white"
          strokeLinecap="round"
          strokeOpacity="0.85"
          strokeWidth="11"
        />
        <circle cx="64" cy="160" fill="white" fillOpacity="0.85" r="6" />
      </svg>
    </div>
  </div>
)
