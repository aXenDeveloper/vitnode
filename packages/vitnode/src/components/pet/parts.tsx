export const MARK_PATH =
  "M109.649 106.082L187.5 61.1613L265.351 106.082L187.5 241.071L109.649 106.082ZM77.6969 148.394V251.232L166.585 302.521L77.6969 148.394ZM208.415 302.521L297.303 251.232V148.394L208.415 302.521Z";

export const HEART_PATH =
  "M0 9L-11 -2L-11 -7L-7 -11L-2 -10L0 -6L2 -10L7 -11L11 -7L11 -2Z";

export const DROP_PATH = "M0 -10C6 -2 8 2 8 6A8 8 0 0 1 -8 6C-8 2 -6 -2 0 -10Z";

export const BLUE = "#3261BF";
export const NAVY = "#1B2140";
export const WHITE = "#FDFEFF";
export const ICE = "#DCE8FF";
export const SKY = "#6C9BF2";
export const AMBER = "#F5B544";
export const PINK = "#F59AB0";

/** Fold shades, from the side facing the light to the side in shadow. */
export const LIT = "#4273D6";
export const LOW = "#2B56AE";
export const SHADE = "#2A4FA6";
export const DEEP = "#27408F";
export const DARK = "#2D3A8F";

/** One fold of paper. The hairline stroke closes the seam between folds. */
export const Facet = ({
  fill,
  opacity,
  points,
}: {
  fill: string;
  opacity?: number;
  points: string;
}) => (
  <polygon
    fill={fill}
    opacity={opacity}
    points={points}
    stroke={opacity ? undefined : fill}
    strokeLinejoin="round"
    strokeWidth="1.5"
  />
);

const LEFT_EYE = 126;
const RIGHT_EYE = 274;
const EYE_Y = 214;

export const hexagon = (cx: number, cy: number, size: number) =>
  `${cx},${cy - 1.12 * size} ${cx + size},${cy - 0.56 * size} ${cx + size},${cy + 0.56 * size} ${cx},${cy + 1.12 * size} ${cx - size},${cy + 0.56 * size} ${cx - size},${cy - 0.56 * size}`;

export const HexEye = ({
  cx,
  cy = EYE_Y,
  size = 25,
  wide,
}: {
  cx: number;
  cy?: number;
  size?: number;
  /** A white eye with a small pupil, for shock. */
  wide?: boolean;
}) => (
  <g className="vn-pet-blink">
    <polygon
      fill={wide ? WHITE : NAVY}
      points={hexagon(cx, cy, size)}
      stroke={NAVY}
      strokeLinejoin="round"
      strokeWidth={wide ? 6 : 2}
    />
    {wide ? (
      <circle cx={cx} cy={cy + 2} fill={NAVY} r={size * 0.28} />
    ) : (
      <path
        d={`M${cx + 0.32 * size} ${cy - 0.72 * size}l${0.36 * size} ${0.4 * size}l${-0.36 * size} ${0.4 * size}l${-0.36 * size} ${-0.4 * size}Z`}
        fill={WHITE}
      />
    )}
  </g>
);

export const OpenEyes = ({
  dx = 0,
  dy = 0,
  wide,
}: {
  dx?: number;
  dy?: number;
  wide?: boolean;
}) => (
  <g transform={dx || dy ? `translate(${dx} ${dy})` : undefined}>
    <HexEye cx={LEFT_EYE} wide={wide} />
    <HexEye cx={RIGHT_EYE} wide={wide} />
  </g>
);

export const HappyEyes = () => (
  <path
    d="M104 224L126 200L148 224M252 224L274 200L296 224"
    stroke={NAVY}
    strokeLinecap="round"
    strokeWidth="8.5"
  />
);

export const SleepyEyes = () => (
  <path
    d="M104 210L126 222L148 210M252 210L274 222L296 210"
    stroke={NAVY}
    strokeLinecap="round"
    strokeWidth="8"
  />
);

export const CatMouth = () => (
  <path
    d="M200 277V288M184 298L200 288L216 298"
    stroke={NAVY}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="5"
  />
);

export const OpenMouth = () => (
  <polygon
    fill={NAVY}
    points="186,286 214,286 200,308"
    stroke={NAVY}
    strokeLinejoin="round"
    strokeWidth="3"
  />
);

export const FlatMouth = () => (
  <path d="M188 292H212" stroke={NAVY} strokeLinecap="round" strokeWidth="5" />
);

export const ZigzagMouth = () => (
  <path
    d="M178 296L189 287L200 296L211 287L222 296"
    stroke={NAVY}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="5"
  />
);

const LeftEar = () => (
  <>
    <Facet fill={LIT} points="62,176 76,44 111,152" />
    <Facet fill={LOW} points="76,44 160,128 111,152" />
  </>
);

const RightEar = () => (
  <>
    <Facet fill={BLUE} points="324,44 240,128 289,152" />
    <Facet fill={DEEP} points="338,176 324,44 289,152" />
  </>
);

export const Ears = ({ twitch = true }: { twitch?: boolean }) => (
  <>
    <g
      className={twitch ? "vn-pet-ear" : undefined}
      style={{ transformOrigin: "111px 152px" }}
    >
      <LeftEar />
    </g>
    <RightEar />
  </>
);

export const DroopyEars = () => (
  <>
    <g transform="rotate(-34 111 152)">
      <LeftEar />
    </g>
    <g transform="rotate(34 289 152)">
      <RightEar />
    </g>
  </>
);

/**
 * The folded tail. It sways unless `rest` is set, which holds it still at that
 * angle in degrees: `0` upright, `58` limp on the ground.
 */
export const Tail = ({
  duration = "2.2s",
  rest,
}: {
  duration?: string;
  rest?: number;
}) => (
  <>
    <Facet fill={BLUE} points="300,400 350,384 366,408 312,432" />
    <g
      className={rest === undefined ? "vn-pet-sway" : undefined}
      style={{ animationDuration: duration, transformOrigin: "358px 396px" }}
      transform={rest ? `rotate(${rest})` : undefined}
    >
      <Facet fill={DARK} points="350,384 372,300 396,316 366,408" />
      <Facet
        fill={NAVY}
        opacity={0.35}
        points="355.5,363 358.8,350.4 378,371.2 373.5,385"
      />
      <Facet
        fill={NAVY}
        opacity={0.35}
        points="363.2,333.6 366.5,321 388.5,339 384,352.8"
      />
      <Facet fill={ICE} points="372,300 362,262 396,316" />
    </g>
  </>
);

/** A raised, waving arm on the left; `flip` mirrors it to the right. */
export const RaisedArm = ({ flip }: { flip?: boolean }) => (
  <g transform={flip ? "translate(400 0) scale(-1 1)" : undefined}>
    <g
      className="vn-pet-wave"
      style={{
        animationDelay: flip ? "-0.4s" : undefined,
        transformOrigin: "116px 382px",
      }}
    >
      <Facet fill={flip ? BLUE : LIT} points="104,392 128,372 78,292 54,312" />
      <Facet fill={flip ? ICE : WHITE} points="78,292 54,312 40,266" />
    </g>
  </g>
);

/** A short arm reaching in from the body's edge, ending in a paw. */
export const ReachArm = ({ flip }: { flip?: boolean }) => (
  <g transform={flip ? "translate(400 0) scale(-1 1)" : undefined}>
    <Facet fill={flip ? DEEP : LIT} points="112,392 124,370 170,380 168,404" />
    <Facet fill={flip ? ICE : WHITE} points="170,380 168,404 186,394" />
  </g>
);

export const Tabby = ({
  arms,
  back,
  chest = true,
  ears = <Ears />,
  eyes = <OpenEyes />,
  front,
  headClassName,
  headTransform,
  motion,
  mouth = <CatMouth />,
  onHead,
  over,
  tail = <Tail />,
}: {
  arms?: React.ReactNode;
  /** Drawn behind the pet and outside its body motion. */
  back?: React.ReactNode;
  /** The white chest kite. Turn it off when a prop covers the chest. */
  chest?: boolean;
  ears?: React.ReactNode;
  eyes?: React.ReactNode;
  /** Drawn in front of the pet, moving with its body. */
  front?: React.ReactNode;
  headClassName?: string;
  headTransform?: string;
  /** Animation class for the whole body. */
  motion?: string;
  mouth?: React.ReactNode;
  /** Drawn on the head, moving with it. */
  onHead?: React.ReactNode;
  /** Drawn in front of the pet and outside its body motion. */
  over?: React.ReactNode;
  tail?: React.ReactNode;
}) => (
  <>
    <polygon fill={NAVY} opacity="0.1" points="92,440 308,440 336,452 64,452" />
    {back}
    <g className={motion}>
      {tail}
      <Facet fill={BLUE} points="136,300 84,432 200,432 156,372 200,318" />
      <Facet fill={DARK} points="264,300 316,432 200,432 244,372 200,318" />
      {chest ? (
        <>
          <Facet fill={WHITE} points="200,318 156,372 200,432" />
          <Facet fill={ICE} points="200,318 244,372 200,432" />
        </>
      ) : (
        <Facet fill={LOW} points="200,318 156,372 200,432 244,372" />
      )}
      <Facet fill={WHITE} points="126,432 140,410 172,410 186,432" />
      <Facet fill={ICE} points="214,432 228,410 260,410 274,432" />

      <g
        className={headClassName}
        style={{ transformOrigin: "200px 330px" }}
        transform={headTransform}
      >
        {ears}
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
        {onHead}
      </g>
      {arms}
      {front}
    </g>
    {over}
  </>
);

export const Oops = () => (
  <Tabby
    ears={<DroopyEars />}
    eyes={<OpenEyes wide />}
    mouth={<ZigzagMouth />}
    over={
      <g transform="translate(352 112) scale(1.5)">
        <path className="vn-pet-drip" d={DROP_PATH} fill={SKY} />
      </g>
    }
    tail={<Tail rest={58} />}
  />
);
