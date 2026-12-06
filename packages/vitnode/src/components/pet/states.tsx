import {
  AMBER,
  BLUE,
  DEEP,
  DroopyEars,
  DROP_PATH,
  Ears,
  Facet,
  FlatMouth,
  HappyEyes,
  HEART_PATH,
  hexagon,
  HexEye,
  ICE,
  LIT,
  LOW,
  MARK_PATH,
  NAVY,
  OpenEyes,
  OpenMouth,
  PINK,
  RaisedArm,
  ReachArm,
  SKY,
  SleepyEyes,
  Tabby,
  Tail,
  WHITE,
  ZigzagMouth,
} from "./parts";

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

const Idle = () => <Tabby />;

const Hello = () => <Tabby arms={<RaisedArm />} mouth={<OpenMouth />} />;

const Coding = () => (
  <Tabby
    back={
      <>
        <path
          d="M322 2H396V40H346L334 54L336 40H322Z"
          fill={WHITE}
          stroke={BLUE}
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <text
          fill={BLUE}
          fontFamily={MONO}
          fontSize="22"
          fontWeight="700"
          textAnchor="middle"
          x="359"
          y="29"
        >
          {"</>"}
        </text>
      </>
    }
    eyes={<OpenEyes dy={6} />}
    front={
      <>
        <Facet fill={NAVY} points="112,344 200,344 200,428 100,428" />
        <Facet fill="#141A33" points="200,344 288,344 300,428 200,428" />
        <path
          d={MARK_PATH}
          fill={WHITE}
          fillRule="evenodd"
          opacity="0.92"
          transform="translate(162.5 348.4) scale(0.2)"
        />
        <Facet fill={SKY} points="84,428 316,428 326,442 74,442" />
        <g className="vn-pet-type">
          <Facet fill={WHITE} points="140,344 150,328 172,328 182,344" />
        </g>
        <g className="vn-pet-type" style={{ animationDelay: "0.18s" }}>
          <Facet fill={ICE} points="218,344 228,328 250,328 260,344" />
        </g>
      </>
    }
  />
);

const Coffee = () => (
  <Tabby
    eyes={<HappyEyes />}
    front={
      <>
        {[186, 200, 214].map((x, index) => (
          <path
            className="vn-pet-steam"
            d={`M${x} 342q-5 -7 0 -14q5 -7 0 -14`}
            key={x}
            stroke={SKY}
            strokeLinecap="round"
            strokeWidth="4"
            style={{ animationDelay: `${index * 0.5}s` }}
          />
        ))}
        <Facet fill={NAVY} points="161,347 239,347 235,358 165,358" />
        <Facet fill={WHITE} points="166,358 200,358 200,426 173,426" />
        <Facet fill={ICE} points="200,358 234,358 227,426 200,426" />
        <Facet fill={BLUE} points="168,376 200,376 200,402 171,402" />
        <Facet fill={LOW} points="200,376 232,376 229,402 200,402" />
        <ReachArm />
        <ReachArm flip />
      </>
    }
  />
);

const Love = () => (
  <Tabby
    eyes={<HappyEyes />}
    front={
      <>
        <g transform="translate(200 384)">
          <g className="vn-pet-pulse">
            <Facet
              fill={PINK}
              points="0,40 -48,-8 -48,-28 -30,-44 -12,-40 0,-26"
            />
            <Facet
              fill="#EE86A0"
              points="0,40 48,-8 48,-28 30,-44 12,-40 0,-26"
            />
          </g>
        </g>
        <Facet fill={WHITE} points="138,386 156,370 160,398" />
        <Facet fill={ICE} points="262,386 244,370 240,398" />
      </>
    }
    over={[
      { delay: "0s", x: 110, y: 84 },
      { delay: "0.9s", x: 296, y: 74 },
      { delay: "1.8s", x: 70, y: 150 },
    ].map(heart => (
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
  />
);

const Music = () => (
  <Tabby
    eyes={<HappyEyes />}
    motion="vn-pet-groove"
    mouth={<OpenMouth />}
    onHead={
      <>
        <path
          d="M58 214L92 118L200 92L308 118L342 214"
          stroke={NAVY}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="12"
        />
        {[50, 350].map(cx => (
          <g key={cx}>
            <polygon fill={NAVY} points={hexagon(cx, 232, 26)} />
            <polygon fill={AMBER} points={hexagon(cx, 232, 11)} />
          </g>
        ))}
      </>
    }
    over={
      <g
        fill={BLUE}
        fontFamily="system-ui, sans-serif"
        fontSize="44"
        fontWeight="700"
      >
        <text className="vn-pet-rise-note" x="352" y="112">
          ♪
        </text>
        <text
          className="vn-pet-rise-note"
          style={{ animationDelay: "0.8s" }}
          x="14"
          y="96"
        >
          ♫
        </text>
        <text
          className="vn-pet-rise-note"
          style={{ animationDelay: "1.6s" }}
          x="372"
          y="56"
        >
          ♪
        </text>
      </g>
    }
    tail={<Tail duration="0.5s" />}
  />
);

const Sleeping = () => (
  <Tabby
    ears={<Ears twitch={false} />}
    eyes={<SleepyEyes />}
    headTransform="translate(0 8)"
    motion="vn-pet-breathe"
    over={
      <g fill={BLUE} fontFamily={MONO} fontWeight="800">
        {[
          { delay: "0s", size: 52, x: 338, y: 132 },
          { delay: "0.8s", size: 40, x: 364, y: 88 },
          { delay: "1.6s", size: 30, x: 384, y: 50 },
        ].map(z => (
          <text
            className="vn-pet-rise-note"
            fontSize={z.size}
            key={z.delay}
            style={{ animationDelay: z.delay }}
            x={z.x}
            y={z.y}
          >
            z
          </text>
        ))}
      </g>
    }
    tail={<Tail rest={0} />}
  />
);

const Thinking = () => (
  <Tabby
    back={
      <g fill={BLUE}>
        {[172, 200, 228].map((cx, index) => (
          <path
            className="vn-pet-dot"
            d={`M${cx} 70l10 10l-10 10l-10-10Z`}
            key={cx}
            style={{ animationDelay: `${index * 0.18}s` }}
          />
        ))}
      </g>
    }
    eyes={<OpenEyes dx={4} dy={-6} />}
    front={
      <>
        <Facet fill={DEEP} points="262,400 286,380 236,326 212,346" />
        <Facet fill={ICE} points="236,326 212,346 204,312" />
      </>
    }
    headClassName="vn-pet-tilt"
  />
);

const CONFETTI = [
  { color: AMBER, delay: "0s", x: 52, y: 46 },
  { color: PINK, delay: "0.5s", x: 104, y: 12 },
  { color: BLUE, delay: "1.1s", x: 168, y: -8 },
  { color: SKY, delay: "0.3s", x: 232, y: -2 },
  { color: AMBER, delay: "0.8s", x: 294, y: 14 },
  { color: PINK, delay: "1.4s", x: 342, y: 48 },
  { color: BLUE, delay: "0.45s", x: 22, y: 100 },
  { color: SKY, delay: "1.05s", x: 370, y: 104 },
];

const Celebrate = () => (
  <Tabby
    arms={
      <>
        <RaisedArm />
        <RaisedArm flip />
      </>
    }
    eyes={<HappyEyes />}
    mouth={<OpenMouth />}
    over={CONFETTI.map(piece => (
      <path
        className="vn-pet-confetti"
        d={`M${piece.x} ${piece.y}l16 4l-10 12Z`}
        fill={piece.color}
        key={`${piece.x}-${piece.y}`}
        style={{ animationDelay: piece.delay }}
      />
    ))}
    tail={<Tail duration="0.6s" />}
  />
);

const Searching = () => (
  <Tabby
    eyes={<HexEye cx={126} />}
    front={
      <g className="vn-pet-scan">
        <Facet
          fill={DEEP}
          points="266.9,372.2 342.9,284.2 361.1,299.8 285.1,387.8"
        />
        <polygon fill={WHITE} points={hexagon(274, 214, 46)} />
        <HexEye cx={274} size={33} />
        <polygon
          fill={BLUE}
          fillOpacity="0.08"
          points={hexagon(274, 214, 46)}
          stroke={NAVY}
          strokeLinejoin="round"
          strokeWidth="10"
        />
        <path
          d="M316 244L350 290"
          stroke={NAVY}
          strokeLinecap="round"
          strokeWidth="14"
        />
        <Facet fill={ICE} points="352,276 368,292 352,308 336,292" />
      </g>
    }
  />
);

const WIFI_ARCS = [
  "M-12 0L0 -10L12 0",
  "M-24 -12L0 -32L24 -12",
  "M-36 -24L0 -54L36 -24",
];

const Offline = () => (
  <Tabby
    eyes={
      <>
        <path
          d="M104 184L148 172"
          stroke={NAVY}
          strokeLinecap="round"
          strokeWidth="5"
        />
        <OpenEyes />
      </>
    }
    mouth={<FlatMouth />}
    over={
      <>
        <g transform="translate(364 74)">
          <path d="M0 6l7 7l-7 7l-7-7Z" fill={BLUE} />
          {WIFI_ARCS.map((d, index) => (
            <path
              className="vn-pet-signal"
              d={d}
              key={d}
              stroke={BLUE}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="7"
              style={{ animationDelay: `${index * 0.25}s` }}
            />
          ))}
          <path
            d="M-34 -50L34 22"
            stroke={WHITE}
            strokeLinecap="round"
            strokeWidth="15"
          />
          <path
            d="M-34 -50L34 22"
            stroke={NAVY}
            strokeLinecap="round"
            strokeWidth="7"
          />
        </g>
        <g transform="translate(346 196) scale(1.3)">
          <path className="vn-pet-drip" d={DROP_PATH} fill={SKY} />
        </g>
      </>
    }
    tail={<Tail rest={58} />}
  />
);

const Oops = () => (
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

const STAR_PATH = "M0 -13L4 -4L13 0L4 4L0 13L-4 4L-13 0L-4 -4Z";

const Dizzy = () => (
  <Tabby
    eyes={[126, 274].map(cx => (
      <path
        className="vn-pet-spin"
        d={`M${cx - 4} 210h9v9h-18v-18h27v27h-36v-36h45`}
        key={cx}
        stroke={NAVY}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="6"
      />
    ))}
    motion="vn-pet-woozy"
    mouth={
      <>
        <ZigzagMouth />
        <polygon
          fill={PINK}
          points="204,298 220,298 212,312"
          stroke={PINK}
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </>
    }
    over={
      <g transform="translate(200 70)">
        {["0s", "-0.8s", "-1.6s"].map(delay => (
          <path
            className="vn-pet-orbit"
            d={STAR_PATH}
            fill={AMBER}
            key={delay}
            style={{ animationDelay: delay }}
          />
        ))}
      </g>
    }
  />
);

const Building = () => (
  <Tabby
    front={
      <g transform="translate(400 0) scale(-1 1)">
        <Facet
          fill={LIT}
          points="264.2,366.9 352.2,290.9 367.8,309.1 279.8,385.1"
        />
        <g className="vn-pet-hammer" style={{ transformOrigin: "360px 300px" }}>
          <path
            d="M360 300V222"
            stroke={WHITE}
            strokeLinecap="round"
            strokeWidth="18"
          />
          <path
            d="M360 300V222"
            stroke={NAVY}
            strokeLinecap="round"
            strokeWidth="10"
          />
          <polygon
            fill={NAVY}
            points="334,204 386,204 386,228 334,228"
            stroke={WHITE}
            strokeLinejoin="round"
            strokeWidth="4"
          />
          <Facet fill={WHITE} points="360,284 376,300 360,316 344,300" />
        </g>
      </g>
    }
    onHead={
      <>
        <Facet fill="#F8C768" points="136,132 148,84 176,62 184,132" />
        <Facet fill={AMBER} points="184,132 176,62 224,62 216,132" />
        <Facet fill="#DE9A2B" points="216,132 224,62 252,84 264,132" />
        <Facet fill="#E8A736" points="104,130 296,130 304,148 96,148" />
      </>
    }
  />
);

export const PET_STATES = {
  idle: Idle,
  hello: Hello,
  coding: Coding,
  coffee: Coffee,
  love: Love,
  music: Music,
  sleeping: Sleeping,
  thinking: Thinking,
  celebrate: Celebrate,
  searching: Searching,
  offline: Offline,
  oops: Oops,
  dizzy: Dizzy,
  building: Building,
};

export type PetState = keyof typeof PET_STATES;
