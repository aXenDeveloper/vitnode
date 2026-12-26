import { useId } from "react";

/** Decorative artwork, or a compressed WebP from the selected edition. */
export function Cover({
  cover = "algebra",
  className = "",
}: {
  cover?: string;
  className?: string;
}) {
  const pattern = useId();
  const grad = useId();
  if (cover === "none") return null;
  if (cover.startsWith("data:image/webp;base64,"))
    return (
      <img
        loading="lazy"
        src={cover}
        alt=""
        className={"aspect-[2/1] w-full object-cover " + className}
      />
    );
  const [base, accent, ink] =
    cover === "geometry"
      ? ["#1b436b", "#ff9867", "#feeabf"]
      : cover === "words"
        ? ["#803250", "#ffd1a7", "#feeee2"]
        : cover === "orbit"
          ? ["#352568", "#c8a9ff", "#e2f89b"]
          : cover === "waves"
            ? ["#184555", "#60cbd7", "#f7dfb4"]
            : ["#125948", "#b2e477", "#fff1d2"];
  return (
    <svg
      aria-hidden="true"
      className={"aspect-[2/1] w-full " + className}
      viewBox="0 0 480 240"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <pattern
          id={pattern}
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 20V0H20" fill="none" stroke="#fff" strokeOpacity=".2" />
        </pattern>
        <linearGradient id={grad} x1="0" x2=".95" y1=".9" y2=".2">
          <stop stopColor={base} />
          <stop offset="1" stopColor={accent} />
        </linearGradient>
      </defs>
      <rect width="480" height="240" fill={base} />
      <rect width="480" height="240" fill={"url(#" + pattern + ")"} />
      <circle cx="455" cy="10" r="127" fill={accent} fillOpacity=".15" />
      <g fill={ink}>
        <path d="M55 30q0 18 18 18-18 0-18 18 0-18-18-18 18 0 18-18M407 162q0 23 23 23-23 0-23 23 0-23-23-23 23 0 23-23" />
      </g>
      {cover === "geometry" ? (
        <>
          <path fill={accent} d="M95 194 176 50l82 144Z" />
          <circle cx="284" cy="124" r="81" fill={"url(#" + grad + ")"} />
          <path fill={ink} d="M284 124V43a81 81 0 0 1 81 81Z" />
          <g stroke={base} strokeWidth="3" fill="none">
            <path d="M284 124l57 57M284 124l74 31M284 124l30 75M284 124v81" />
          </g>
          <path
            d="M205 211 289 63l82 148Z"
            fill="none"
            stroke={ink}
            strokeWidth="2"
          />
        </>
      ) : cover === "words" ? (
        <>
          <path
            d="M93 50h167a22 22 0 0 1 22 22v66a22 22 0 0 1-22 22h-91l-40 30v-30H93a22 22 0 0 1-22-22V72a22 22 0 0 1 22-22"
            fill={accent}
          />
          <path
            fill={ink}
            d="M230 85h131a21 21 0 0 1 21 21v53a21 21 0 0 1-21 21h-13v27l-36-27h-82a21 21 0 0 1-21-21v-53a21 21 0 0 1 21-21"
          />
          <g fill={base}>
            <text x="114" y="129" fontSize="76" fontFamily="Georgia,serif">
              A
            </text>
            {[254, 295, 336].map(x => (
              <circle key={x} cx={x} cy="132" r="8" />
            ))}
          </g>
        </>
      ) : cover === "orbit" ? (
        <>
          <circle cx="233" cy="120" r="81" fill={"url(#" + grad + ")"} />
          <g
            fill="none"
            stroke={ink}
            strokeWidth="3"
            transform="rotate(-23 233 120)"
          >
            <ellipse cx="233" cy="120" rx="157" ry="33" />
            <ellipse cx="233" cy="120" rx="186" ry="49" strokeWidth="1" />
          </g>
          <circle cx="385" cy="90" r="14" fill={ink} />
          <circle cx="126" cy="69" r="8" fill={accent} />
        </>
      ) : cover === "waves" ? (
        <g fill="none">
          {Array.from({ length: 16 }, (_, i) => (
            <path
              key={i}
              d={
                "M-5 " + String(90 + i * 7) + " Q62 0 136 120 T272 110 T490 117"
              }
              transform={"translate(0 " + String(6 * i - 34) + ")"}
              stroke={i === 5 ? ink : accent}
              strokeWidth={i === 5 ? 7 : 2}
            />
          ))}
        </g>
      ) : (
        <>
          <rect
            x="83"
            y="45"
            width="147"
            height="147"
            rx="14"
            fill={accent}
            transform="rotate(-12 156 118)"
          />
          <circle cx="311" cy="119" r="88" fill={ink} />
          <path d="M311 31v88l74-47A88 88 0 0 0 311 31Z" fill={accent} />
          <path
            d="M311 31v88l74-47"
            fill="none"
            stroke={base}
            strokeWidth="3"
          />
          <g
            stroke={base}
            strokeWidth="13"
            fill="none"
            transform="rotate(-12 156 118)"
          >
            <circle cx="136" cy="95" r="14" />
            <circle cx="178" cy="141" r="14" />
            <path d="m122 161 68-86" />
          </g>
        </>
      )}
    </svg>
  );
}
