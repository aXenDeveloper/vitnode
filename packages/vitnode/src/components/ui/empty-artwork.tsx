import type { ReactNode } from "react";

// All drawings share a 320 × 160 artboard. Keep the main shapes legible in a
// 128px widget, and let the feature icon occupy a natural spot in each scene.
const surface = {
  fill: "var(--card)",
  stroke: "var(--border)",
  strokeWidth: 2,
};
const raised = {
  fill: "var(--muted)",
  stroke: "var(--border)",
  strokeWidth: 2,
};
const blue = "var(--primary)";
const lift =
  "ease-fluid origin-center transition-transform duration-200 motion-safe:group-hover/empty:-translate-y-1 motion-reduce:transition-none";
const drift =
  "ease-fluid origin-center transition-transform duration-200 motion-safe:group-hover/empty:translate-x-1 motion-reduce:transition-none";

const Lines = ({ d }: { d: string }) => (
  <path
    d={d}
    stroke="currentColor"
    strokeWidth="7"
    strokeLinecap="round"
    opacity=".23"
    fill="none"
  />
);
const Badge = ({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) =>
  children ? (
    <g transform={`translate(${x} ${y}) rotate(7)`}>
      <rect x="-21" y="-21" width="42" height="42" rx="12" fill={blue} />
      <svg
        x="-13"
        y="-13"
        width="26"
        height="26"
        className="text-primary-foreground"
        fontSize="26"
      >
        {children}
      </svg>
    </g>
  ) : null;

const Portrait = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r="35" {...surface} />
    <circle r="31" fill={blue} opacity=".16" />
    <circle r="10" cy="-7" fill={blue} />
    <path d="M-21 20Q0-10 21 20A29 29 0 0 1-21 20" fill={blue} />
  </g>
);

const drawings = {
  warnings: (icon: ReactNode) => (
    <>
      <g transform="rotate(-7 156 80)">
        <path
          d="M142 20Q156-1 170 20L241 119Q252 141 227 141H85Q60 141 71 119Z"
          {...raised}
        />
        <path
          d="M156 23 231 130H81Z"
          stroke={blue}
          strokeWidth="4"
          fill={blue}
          fillOpacity=".15"
          strokeLinejoin="round"
        />
        <path
          d="M156 62V91M156 111V112"
          stroke={blue}
          strokeWidth="12"
          strokeLinecap="round"
        />
      </g>
      <g className={lift}>
        <Badge x={223} y={116}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  credits: (icon: ReactNode) => (
    <>
      {[116, 95, 74, 53].map(y => (
        <g key={y} transform={`translate(115 ${y})`}>
          <path d="M-55 0V15A55 17 0 0 0 55 15V0Z" {...raised} />
          <ellipse rx="55" ry="17" {...surface} />
        </g>
      ))}
      <g className={lift}>
        <circle cx="206" cy="83" r="56" {...raised} />
        <circle
          cx="206"
          cy="83"
          r="47"
          stroke={blue}
          strokeWidth="4"
          fill={blue}
          fillOpacity=".18"
        />
        <Badge x={206} y={83}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  blocked: (icon: ReactNode) => (
    <>
      <g transform="translate(152 81) scale(1.7)">
        <Portrait x={0} y={0} />
      </g>
      <circle
        cx="152"
        cy="81"
        r="61"
        stroke={blue}
        strokeWidth="9"
        fill="none"
      />
      <path d="M108 37 196 125" stroke="var(--card)" strokeWidth="17" />
      <path
        d="M108 37 196 125"
        stroke={blue}
        strokeWidth="9"
        strokeLinecap="round"
      />
      <g className={lift}>
        <Badge x={219} y={99}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  document: (icon: ReactNode) => (
    <g transform="rotate(-7 157 80)">
      <path
        d="M100 23Q100 12 111 12H180L218 50V137Q218 148 207 148H111Q100 148 100 137Z"
        {...surface}
      />
      <path d="M180 12V39Q180 50 191 50H218" {...raised} />
      <path
        d="M121 39H157"
        stroke={blue}
        strokeWidth="9"
        strokeLinecap="round"
      />
      <Lines d="M121 68H197M121 84H188M121 100H197M121 116H155" />
      <g className={drift}>
        <Badge x={211} y={120}>
          {icon}
        </Badge>
      </g>
    </g>
  ),
  replies: (icon: ReactNode) => (
    <>
      <circle cx="58" cy="45" r="20" {...raised} />
      <path
        d="M58 76V105Q58 119 72 119H101M88 106L101 119 88 132"
        fill="none"
        stroke={blue}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="92" y="16" width="157" height="62" rx="16" {...surface} />
      <Lines d="M113 38H216M113 55H174" />
      <g className={drift}>
        <rect x="120" y="95" width="154" height="48" rx="14" {...raised} />
        <Lines d="M140 119H199" />
        <Badge x={248} y={119}>
          {icon}
        </Badge>
      </g>
    </>
  ),

  list: (icon: ReactNode) => (
    <>
      {[0, 1, 2].map(i => (
        <g key={i} transform={`translate(${i === 1 ? 61 : 46} ${11 + i * 49})`}>
          <g className={i === 1 ? drift : undefined}>
            <rect
              width="210"
              height="40"
              rx="11"
              {...(i === 1 ? raised : surface)}
            />
            <rect
              x="14"
              y="10"
              width="20"
              height="20"
              rx="6"
              fill={blue}
              opacity={i === 1 ? 0.9 : 0.35}
            />
            <Lines d={`M50 20h${[90, 111, 55][i]}`} />
          </g>
        </g>
      ))}
      <Badge x={245} y={80}>
        {icon}
      </Badge>
    </>
  ),
  automation: (icon: ReactNode) => (
    <>
      <g transform="rotate(-16 160 80)">
        <ellipse
          cx="160"
          cy="80"
          rx="122"
          ry="40"
          stroke={blue}
          strokeWidth="2"
          fill="none"
          strokeDasharray="5 6"
        />
        <ellipse
          cx="160"
          cy="80"
          rx="82"
          ry="58"
          stroke="currentColor"
          opacity=".23"
          strokeWidth="2"
          fill="none"
        />
        <circle cx="38" cy="80" r="13" {...raised} />
        <circle cx="232" cy="108" r="9" fill={blue} />
        <circle cx="133" cy="25" r="5" fill={blue} />
      </g>
      <g className={lift}>
        <path
          d="M160 12Q172 68 228 80Q172 92 160 148Q148 92 92 80Q148 68 160 12Z"
          {...raised}
        />
        <Badge x={160} y={80}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  media: (icon: ReactNode) => (
    <g transform="rotate(-6 160 80)">
      <rect x="50" y="18" width="220" height="124" rx="14" {...raised} />
      {[30, 119].map(y => (
        <g key={y}>
          {Array.from({ length: 10 }, (_, i) => (
            <rect
              key={i}
              x={63 + i * 20}
              y={y}
              width="12"
              height="9"
              rx="2"
              fill="currentColor"
              opacity=".22"
            />
          ))}
        </g>
      ))}
      <rect x="54" y="48" width="212" height="62" rx="5" {...surface} />
      <g className={lift}>
        <Badge x={160} y={79}>
          {icon}
        </Badge>
      </g>
    </g>
  ),

  discussion: (icon: ReactNode) => (
    <>
      <g transform="rotate(-8 131 68)">
        <path
          d="M64 22H191Q213 22 213 44V80Q213 102 191 102H99L69 122V102Q42 102 42 80V44Q42 22 64 22Z"
          {...surface}
        />
        <circle cx="74" cy="51" r="13" fill={blue} opacity=".8" />
        <Lines d="M99 48H181M99 62H154M62 82H127" />
      </g>
      <g className={lift}>
        <path
          d="M157 61H245Q267 61 267 83V103Q267 125 245 125V146L211 125H157Q135 125 135 103V83Q135 61 157 61Z"
          {...raised}
        />
        {[179, 201, 223].map(x => (
          <circle key={x} cx={x} cy="94" r="6" fill={blue} />
        ))}
        <Badge x={253} y={57}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  search: (icon: ReactNode) => (
    <>
      <g transform="rotate(-5 150 78)">
        <rect x="43" y="23" width="190" height="42" rx="21" {...raised} />
        <svg
          x="57"
          y="32"
          width="24"
          height="24"
          className="text-primary"
          fontSize="24"
        >
          {icon}
        </svg>
        <Lines d="M95 44H165" />
        {[80, 110].map(y => (
          <g key={y} transform={`translate(57 ${y})`}>
            <rect width="17" height="17" rx="5" fill={blue} opacity=".48" />
            <Lines d="M30 8H131" />
          </g>
        ))}
      </g>
      <g className={drift}>
        <path
          d="M240 111 269 140"
          stroke={blue}
          strokeWidth="17"
          strokeLinecap="round"
        />
        <circle cx="211" cy="80" r="46" {...surface} />
        <circle
          cx="211"
          cy="80"
          r="42"
          fill={blue}
          fillOpacity=".15"
          stroke={blue}
          strokeWidth="6"
        />
        <path
          d="M186 70Q193 54 210 53"
          stroke="currentColor"
          strokeOpacity=".5"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M198 83H224"
          stroke={blue}
          strokeWidth="7"
          strokeLinecap="round"
        />
      </g>
    </>
  ),
  timeline: (icon: ReactNode) => (
    <>
      <path
        d="M77 18V142"
        stroke={blue}
        strokeWidth="3"
        strokeDasharray="5 6"
        opacity=".7"
      />
      {[29, 80, 131].map((y, i) => (
        <g key={y} opacity={i === 1 ? 1 : 0.6}>
          <circle cx="77" cy={y} r="12" {...surface} />
          <circle cx="77" cy={y} r="6" fill={blue} />
          <rect
            x="103"
            y={y - 18}
            width={i === 1 ? 153 : 118}
            height="36"
            rx="12"
            {...raised}
          />
          <Lines d={`M122 ${y}h${[68, 99, 44][i]}`} />
        </g>
      ))}
      <g className={drift}>
        <Badge x={251} y={82}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  members: (icon: ReactNode) => (
    <>
      <g opacity=".65">
        <Portrait x={83} y={72} />
        <Portrait x={237} y={72} />
      </g>
      <g className={lift}>
        <g transform="translate(160 79) scale(1.63)">
          <Portrait x={0} y={0} />
        </g>
        <Badge x={204} y={120}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  notifications: (icon: ReactNode) => (
    <>
      <g transform="rotate(-9 160 80)">
        <path
          d="M66 54 147 9Q160 2 173 9L254 54V124Q254 140 238 140H82Q66 140 66 124Z"
          {...raised}
        />
        <g className={lift}>
          <rect x="88" y="29" width="144" height="96" rx="12" {...surface} />
          <Lines d="M112 51H194M112 69H167" />
        </g>
        <path
          d="M66 54 160 108 254 54V123Q254 140 237 140H83Q66 140 66 123Z"
          {...raised}
        />
        <path d="M72 135 148 95Q160 88 172 95L248 135" {...raised} />
      </g>
      <Badge x={237} y={42}>
        {icon}
      </Badge>
    </>
  ),
  devices: (icon: ReactNode) => (
    <>
      <rect x="47" y="18" width="192" height="112" rx="14" {...raised} />
      <rect x="56" y="27" width="174" height="94" rx="7" {...surface} />
      <path d="M31 130H255Q255 141 240 141H46Q31 141 31 130" {...raised} />
      <path
        d="m93 94 32-32 19 18 42-38"
        fill="none"
        stroke={blue}
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity=".62"
      />
      <g className={lift}>
        <rect x="206" y="40" width="63" height="111" rx="14" {...raised} />
        <Lines d="M231 52H244M233 139H242" />
        <Badge x={237} y={96}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  files: (icon: ReactNode) => (
    <>
      <path
        d="M58 37Q58 20 75 20H126L146 40H243Q260 40 260 57V121Q260 141 240 141H78Q58 141 58 121Z"
        {...raised}
      />
      <g className={lift}>
        <g transform="rotate(-7 158 72)">
          <rect x="85" y="26" width="144" height="90" rx="12" {...surface} />
          <Lines d="M106 47H184M106 62H157" />
        </g>
      </g>
      <path
        d="M52 78Q50 65 67 65H142L156 78H254Q270 78 266 94L257 130Q254 143 239 143H78Q63 143 61 130Z"
        {...raised}
      />
      <path
        d="M52 78Q50 65 67 65H142L156 78H254Q270 78 266 94L257 130Q254 143 239 143H78Q63 143 61 130Z"
        fill={blue}
        opacity=".18"
      />
      <Badge x={215} y={110}>
        {icon}
      </Badge>
    </>
  ),
  chart: (icon: ReactNode) => (
    <>
      <path
        d="M48 139H272"
        stroke="currentColor"
        opacity=".25"
        strokeWidth="3"
      />
      {[42, 74, 55, 99, 80].map((h, i) => (
        <rect
          key={h}
          x={63 + i * 42}
          y={131 - h}
          width="26"
          height={h}
          rx="7"
          fill={blue}
          opacity={0.25 + i * 0.12}
        />
      ))}
      <g className={lift}>
        <path
          d="M59 74 119 35 159 56 210 16 251 27"
          stroke="currentColor"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
          opacity=".55"
        />
        <Badge x={248} y={32}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  dashboard: (icon: ReactNode) => (
    <>
      <rect x="55" y="18" width="81" height="68" rx="13" {...surface} />
      <rect x="55" y="96" width="81" height="44" rx="12" {...raised} />
      <rect x="146" y="74" width="119" height="66" rx="12" {...surface} />
      <circle
        cx="95"
        cy="52"
        r="18"
        fill="none"
        stroke={blue}
        strokeWidth="9"
        strokeDasharray="83 30"
      />
      <Lines d="M72 118H115M165 96H228M165 114H205" />
      <g className={lift} transform="rotate(5 205 39)">
        <rect x="146" y="14" width="119" height="50" rx="12" {...raised} />
        <Badge x={205} y={39}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  calendar: (icon: ReactNode) => (
    <g transform="rotate(-6 160 80)">
      <rect x="73" y="22" width="174" height="121" rx="16" {...surface} />
      <path
        d="M73 56V38Q73 22 89 22H231Q247 22 247 38V56"
        fill={blue}
        opacity=".64"
      />
      <path
        d="M111 12V34M209 12V34"
        stroke="currentColor"
        strokeWidth="8"
        strokeLinecap="round"
      />
      {Array.from({ length: 15 }, (_, i) => (
        <rect
          key={i}
          x={94 + (i % 5) * 29}
          y={68 + Math.floor(i / 5) * 23}
          width="15"
          height="12"
          rx="4"
          opacity={i === 7 ? 1 : 0.2}
          fill={i === 7 ? blue : "currentColor"}
        />
      ))}
      <g className={lift}>
        <Badge x={238} y={125}>
          {icon}
        </Badge>
      </g>
    </g>
  ),
  history: (icon: ReactNode) => (
    <>
      <path
        d="M92 44H52M79 81H32M92 118H60"
        stroke="currentColor"
        opacity=".22"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="170" cy="80" r="66" {...raised} />
      <circle cx="170" cy="80" r="56" {...surface} />
      <path
        d="M170 40V80L201 97"
        fill="none"
        stroke={blue}
        strokeWidth="9"
        strokeLinecap="round"
      />
      <g className={lift}>
        <Badge x={226} y={114}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  roles: (icon: ReactNode) => (
    <>
      <g transform="rotate(-9 154 78)">
        <path d="M154 8 229 32Q229 122 154 150 79 122 79 32Z" {...raised} />
        <path
          d="M154 21 215 41Q213 111 154 136 95 111 93 41Z"
          stroke={blue}
          strokeWidth="3"
          fill={blue}
          fillOpacity=".12"
        />
        <path
          d="M128 66 154 49 180 66M128 90 154 73 180 90"
          fill="none"
          stroke={blue}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g className={lift}>
        <Badge x={219} y={110}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  identity: (icon: ReactNode) => (
    <g transform="rotate(-6 160 80)">
      <rect x="55" y="22" width="210" height="118" rx="16" {...raised} />
      <Lines d="M145 35H175M162 68H230M162 86H205" />
      <Portrait x={106} y={83} />
      <g className={lift}>
        <Badge x={234} y={122}>
          {icon}
        </Badge>
      </g>
    </g>
  ),
  security: (icon: ReactNode) => (
    <>
      <path
        d="M120 81V53A40 40 0 0 1 200 53V81"
        fill="none"
        stroke={blue}
        strokeWidth="16"
      />
      <rect x="85" y="59" width="150" height="85" rx="18" {...raised} />
      <circle cx="160" cy="92" r="13" fill={blue} />
      <path
        d="M160 91V120"
        stroke={blue}
        strokeWidth="12"
        strokeLinecap="round"
      />
      <g className={drift}>
        <Badge x={230} y={116}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  navigation: (icon: ReactNode) => (
    <>
      <path
        d="M160 43V75M66 109V75H254V109M160 75V109"
        stroke={blue}
        strokeWidth="4"
        fill="none"
        strokeLinejoin="round"
      />
      {[66, 160, 254].map(x => (
        <rect
          key={x}
          x={x - 33}
          y="100"
          width="66"
          height="39"
          rx="12"
          {...raised}
        />
      ))}
      <g className={lift}>
        <rect x="108" y="10" width="104" height="52" rx="14" {...surface} />
        <Badge x={160} y={36}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  integrations: (icon: ReactNode) => (
    <>
      <g transform="rotate(-20 160 80)" fill="none" strokeWidth="20">
        <rect
          x="51"
          y="44"
          width="119"
          height="72"
          rx="36"
          stroke="currentColor"
          opacity=".23"
        />
        <rect
          x="150"
          y="44"
          width="119"
          height="72"
          rx="36"
          stroke={blue}
          opacity=".8"
        />
      </g>
      <g className={lift}>
        <Badge x={160} y={80}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  tags: (icon: ReactNode) => (
    <g transform="rotate(-14 160 80)">
      <path d="M65 39 104 17H224Q239 17 239 32V93H65Z" {...surface} />
      <path
        d="M47 85 105 40H245Q259 40 259 54V119Q259 133 245 133H105Z"
        {...raised}
      />
      <circle cx="90" cy="86" r="10" {...surface} />
      <Lines d="M127 86H187" />
      <g className={lift}>
        <Badge x={226} y={86}>
          {icon}
        </Badge>
      </g>
    </g>
  ),
  reports: (icon: ReactNode) => (
    <>
      <path
        d="M93 140H176"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        opacity=".2"
      />
      <path
        d="M111 16V137"
        stroke="currentColor"
        strokeWidth="8"
        strokeLinecap="round"
        opacity=".66"
      />
      <g className={drift}>
        <path
          d="M114 24C158 0 186 52 242 23L229 61 242 97C186 126 158 74 114 98Z"
          fill={blue}
          opacity=".6"
        />
        <Badge x={111} y={67}>
          {icon}
        </Badge>
      </g>
    </>
  ),
  approvals: (icon: ReactNode) => (
    <g transform="rotate(6 158 80)">
      <rect x="92" y="17" width="133" height="132" rx="14" {...raised} />
      <rect x="102" y="27" width="113" height="112" rx="8" {...surface} />
      <rect x="131" y="10" width="56" height="27" rx="8" fill={blue} />
      {[56, 84, 112].map(y => (
        <g key={y} transform={`translate(116 ${y})`}>
          <path d="M0 4 5 9 15-2" stroke={blue} strokeWidth="4" fill="none" />
          <Lines d="M30 4H74" />
        </g>
      ))}
      <g className={lift}>
        <Badge x={221} y={116}>
          {icon}
        </Badge>
      </g>
    </g>
  ),
  reactions: (icon: ReactNode) => (
    <>
      <g transform="rotate(-10 150 80)">
        <path
          d="M146 145 77 80C34 33 104-17 146 35 188-17 258 33 215 80Z"
          fill={blue}
          fillOpacity=".24"
          stroke={blue}
          strokeWidth="5"
        />
        <path
          d="M90 53Q94 35 109 37"
          stroke={blue}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
        />
      </g>
      <g className={lift}>
        <Badge x={223} y={98}>
          {icon}
        </Badge>
      </g>
    </>
  ),
} satisfies Record<string, (icon: ReactNode) => ReactNode>;

export type EmptyArtworkName = keyof typeof drawings;

/** Decorative content-specific artwork with the caller’s icon embedded in the scene. */
export const EmptyArtwork = ({
  illustration,
  children,
}: {
  illustration: EmptyArtworkName;
  children: ReactNode;
}) => (
  <svg
    aria-hidden
    className="text-foreground block w-full drop-shadow-lg"
    viewBox="0 0 320 160"
    fill="currentColor"
  >
    {drawings[illustration](children)}
  </svg>
);
