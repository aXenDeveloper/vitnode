// Mirror the workstation, but keep the approval mark and flag facing the reader.
export const Reviewer = ({ flagged = false }: { flagged?: boolean }) => {
  const accent = flagged ? '#ff804b' : '#2869d6'
  const light = flagged ? '#ffd486' : '#71f4ff'
  return (
    <>
      <g transform={flagged ? 'translate(440 0) scale(-1 1)' : undefined}>
        <path d="M0 248H308L377 305H0Z" fill="#659ade" />
        <path d="M0 269H330L383 332H0Z" fill="#234984" />
        <path d="M0 279H355L440 380H0Z" fill="#102950" />
        {Array.from({ length: 6 }, (_, i) => (
          <path d={`M${16 + i * 51} 291h29v9h-29Z`} fill="#5280b6" key={i} />
        ))}
        <path d="M0 320H147L208 380H0Z" fill="#284c80" />
        <path d="M0 330H136L186 380H0Z" fill="#091e40" />
        <path d="M96 148H128V204H96Z" fill="#254980" />
        <path
          d="M65 245V204Q65 178 91 178H135Q161 178 161 204V245Z"
          fill="#edf6ff"
        />
        <path d="M133 178Q161 178 161 204V245H125Z" fill="#b3d2f3" />
        <path
          d="M53 248H172M81 202H111"
          stroke="#1b386a"
          strokeLinecap="round"
          strokeWidth="13"
        />
        <circle cx="87" cy="202" fill={light} r="4" />
        <g transform={flagged ? 'rotate(11 120 117)' : 'rotate(-6 120 117)'}>
          <g className="sp-review-head">
            <g className="sp-nod">
              <path d="M100 78 87 36" stroke="#20417b" strokeWidth="7" />
              <circle cx="87" cy="35" fill={accent} r="12" />
              <circle cx="84" cy="31" fill="white" r="4" />
              <rect
                fill="#b3cfef"
                height="111"
                rx="45"
                width="157"
                x="36"
                y="58"
              />
              <rect
                fill="#f3faff"
                height="100"
                rx="42"
                width="151"
                x="45"
                y="58"
              />
              <rect
                fill="#254576"
                height="48"
                rx="14"
                width="34"
                x="24"
                y="95"
              />
              <rect
                fill={accent}
                height="44"
                rx="12"
                width="24"
                x="24"
                y="95"
              />
              <rect
                fill="#0c2450"
                height="71"
                rx="31"
                width="119"
                x="72"
                y="77"
              />
              <path
                d="M82 112Q82 85 109 85H158Q175 85 180 100L82 118Z"
                fill="#203f70"
              />
              <g className="sp-review-eyes" fill={light}>
                <rect height="27" rx="7" width="14" x="110" y="99" />
                <rect height="27" rx="7" width="14" x="157" y="99" />
              </g>
              {flagged ? (
                <path
                  d="M128 94 105 85M151 94 172 85"
                  stroke={light}
                  strokeLinecap="round"
                  strokeWidth="5"
                />
              ) : (
                <path
                  d="M133 123q7 9 14 0"
                  fill="none"
                  stroke={light}
                  strokeLinecap="round"
                  strokeWidth="4"
                />
              )}
            </g>
          </g>
        </g>
        <path
          d="M156 200Q189 253 230 193"
          fill="none"
          stroke="#18345b"
          strokeWidth="21"
        />
        <circle cx="164" cy="207" fill={accent} r="18" />
        <circle cx="164" cy="207" fill="#fffae7" r="8" />
      </g>
      <g
        transform={
          flagged
            ? 'translate(173 148) rotate(-8)'
            : 'translate(277 153) rotate(9)'
        }
      >
        <g className="sp-post">
          <rect
            fill="#3e73ad"
            height="104"
            rx="13"
            width="130"
            x="-65"
            y="-48"
          />
          <rect
            fill="#fffdf3"
            height="102"
            rx="13"
            width="130"
            x="-65"
            y="-53"
          />
          <circle
            className="sp-avatar"
            color={accent}
            cx="-37"
            cy="-25"
            fill={accent}
            r="14"
          />
          <path
            d="M-39-22a6 6 0 1 1 4 0q6 1 8 7a14 14 0 0 1-20 0q2-6 8-7"
            fill="#ffe8be"
          />
          <path
            d="M-10-25H34"
            stroke="#365480"
            strokeLinecap="round"
            strokeWidth="9"
          />
          <path
            className="sp-lines"
            d="M-45 3H44M-45 19H22M-45 34H-7"
            stroke="#93afd4"
            strokeLinecap="round"
            strokeWidth="6"
          />
          <g className="sp-scan" fill={flagged ? '#ff8b38' : '#13b798'}>
            <rect height="13" opacity=".22" width="130" x="-65" y="-13" />
            <rect height="4" rx="2" width="140" x="-70" y="-2" />
          </g>
          <g transform={flagged ? 'translate(-51 38)' : 'translate(50 34)'}>
            <g className="sp-verdict">
              <circle
                fill={flagged ? '#d94433' : '#008962'}
                r="30"
                stroke="#fff9ed"
                strokeWidth="5"
              />
              {flagged ? (
                <path
                  d="M-11 16V-15C-1-23 3-10 15-16V2C4 10 0-3-7 3V16Z"
                  fill="#fff9ed"
                />
              ) : (
                <path
                  d="M-14 0 -4 10 14-10"
                  fill="none"
                  stroke="#fff9ed"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="7"
                />
              )}
            </g>
          </g>
        </g>
      </g>
      <g transform={flagged ? 'translate(440 0) scale(-1 1)' : undefined}>
        <rect fill="#a8c6f2" height="39" rx="14" width="36" x="195" y="175" />
        <path
          d="M209 185H226M209 198H226"
          stroke="#f7fcff"
          strokeLinecap="round"
          strokeWidth="9"
        />
      </g>
    </>
  )
}
