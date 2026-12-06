// Two poses the pet component does not have, folded from the pet's own parts
// and colours for the home page: a head that peeks over an edge, and Tabby
// lying along a ledge with its tail hanging down.
import {
  BLUE,
  CatMouth,
  DARK,
  DEEP,
  Ears,
  Facet,
  HappyEyes,
  ICE,
  LIT,
  LOW,
  OpenEyes,
  PINK,
  SHADE,
  SKY,
  SleepyEyes,
  WHITE,
} from '@vitnode/core/components/pet/parts'
import { PET_CSS } from '@vitnode/core/components/pet/styles'
import { cn } from 'cn'

export type Eyes = 'happy' | 'open' | 'sleepy' | 'wide'

const EYES: Record<Eyes, React.ReactNode> = {
  happy: <HappyEyes />,
  open: <OpenEyes />,
  sleepy: <SleepyEyes />,
  wide: <OpenEyes wide />,
}

const PetStyle = () => (
  <style href="vitnode-pet" precedence="vitnode-pet">
    {PET_CSS}
  </style>
)

/** Tabby's head, in the pet's own coordinates (about 44 to 356 wide, 44 to 336 tall). */
const Head = ({ eyes }: { eyes: Eyes }) => (
  <>
    <Ears />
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
    {EYES[eyes]}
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
    <CatMouth />
  </>
)

/**
 * Only the head and two paws, for peeking over an edge. The bottom of the
 * drawing is the edge: the paws rest on it.
 */
export const PeekingTabby = ({
  className,
  eyes = 'open',
}: {
  className?: string
  eyes?: Eyes
}) => (
  <>
    <PetStyle />
    <svg
      aria-hidden
      className={cn('vitnode-pet block overflow-visible', className)}
      fill="none"
      viewBox="30 36 340 304"
    >
      <Head eyes={eyes} />
      <Facet fill={WHITE} points="66,316 110,316 106,340 70,340" />
      <Facet fill={ICE} points="290,316 334,316 330,340 294,340" />
    </svg>
  </>
)

/**
 * Tabby lying along a ledge: head on its paws at the front, the tail hanging
 * down over the edge and swaying. The ledge runs through the drawing at 71.5%
 * of its height (236 of 330); the paws and the tail hang below it.
 */
export const LyingTabby = ({
  className,
  eyes = 'open',
}: {
  className?: string
  eyes?: Eyes
}) => (
  <>
    <PetStyle />
    <svg
      aria-hidden
      className={cn('vitnode-pet block overflow-visible', className)}
      fill="none"
      viewBox="0 0 560 330"
    >
      <g
        className="vn-pet-sway"
        style={{ animationDuration: '2.8s', transformOrigin: '474px 222px' }}
      >
        <Facet fill={DARK} points="458,214 488,214 496,298 470,302" />
        <Facet fill={ICE} points="470,302 496,298 488,326" />
      </g>
      <g className="vn-pet-breathe">
        <Facet fill={BLUE} points="188,236 214,128 330,112 330,236" />
        <Facet fill={LIT} points="214,128 330,112 296,152" />
        <Facet fill={DARK} points="330,112 438,124 488,182 494,236 330,236" />
        <Facet fill={DEEP} points="438,124 488,182 430,196" />
        <Facet fill={ICE} points="416,236 438,212 478,212 494,236" />
      </g>
      <g transform="translate(34 28) scale(0.62)">
        <Head eyes={eyes} />
      </g>
      <Facet fill={WHITE} points="90,230 128,230 124,258 94,258" />
      <Facet fill={ICE} points="180,230 218,230 214,258 184,258" />
    </svg>
  </>
)
