import { Edge, Gulls, Horizon, Stars } from '@/site/marketing/backdrop'

const Hills = () => (
  <Horizon>
    <path
      d="M0 164 112 202 225 181 380 265 452 242 622 292 875 245 1012 276 1220 224 1318 244 1451 184 1600 162V380H0Z"
      fill="var(--sp-mid)"
    />
    <path
      d="M0 233 186 261 381 298 589 279 827 315 1260 267 1370 236 1454 257 1600 216V380H0Z"
      fill="var(--sp-wood)"
    />
    <path
      d="M0 263 175 287 302 341 703 355 1280 318 1460 272 1600 264V380H0Z"
      fill="var(--sp-pine)"
    />
  </Horizon>
)

const Block = ({ color, side }: { color: string; side: string }) => (
  <g>
    <path d="M0 0h74l15 10v68H15L0 68Z" fill={side} />
    <path
      d="M0 0h26a12 12 0 1 1 22 0h26v24a12 12 0 1 0 0 20v24H0V44a12 12 0 1 1 0-20Z"
      fill={color}
    />
    <path d="M0 0h26L0 52Z" fill="#fff" opacity=".24" />
  </g>
)

export const Assembly = () => (
  <>
    <Hills />
    <Edge>
      <g color="var(--sp-wood)" transform="translate(255 42)">
        <Gulls />
      </g>
      <path
        d="M64 273V72h35v201M66 74l31 33-31 34 31 34-31 34 31 34-31 30M19 79 82 24l160 54"
        fill="none"
        stroke="#284465"
        strokeWidth="6"
      />
      <path
        d="M12 72h245v15H12zM76 15h13v57H76zM51 87h66v42H51z"
        fill="#ffb751"
      />
      <path
        d="M57 93h27v24H57zM90 93h20v24H90zM17 87h30v26H17z"
        fill="#375579"
      />
      <path
        className="ps-cable"
        d="M199 82v58"
        stroke="#334862"
        strokeWidth="4"
      />
      <g className="ps-lift">
        <path
          d="M199 140l-28 25m28-25 29 25"
          fill="none"
          stroke="#334862"
          strokeWidth="4"
        />
        <g transform="translate(163 160)">
          <Block color="#ff9344" side="#c95332" />
        </g>
      </g>
      <g transform="translate(125 246)">
        <Block color="#55ddba" side="#247b84" />
      </g>
      <path d="M0 264h112l86 48 60 68H0Z" fill="var(--sp-pine)" />
    </Edge>
    <Edge
      pet={{
        action: 'finish_build',
        state: 'building',
        x: 352,
        y: 259,
      }}
      right
    >
      <Stars />
      <g transform="translate(200 195)">
        <Block color="#55ddba" side="#247b84" />
      </g>
      <g className="ps-fit">
        <g transform="translate(200 127)">
          <Block color="#6595ff" side="#324fae" />
        </g>
      </g>
      <g className="ps-done" fill="#fff">
        <path d="m219 161 13 13 24-27 6 6-30 33-19-19Z" />
      </g>
      <path d="M165 259h275v121H283L165 283Z" fill="var(--sp-wood)" />
      <path d="M165 275h275v105H262Z" fill="var(--sp-pine)" />
      {[195, 237, 279, 321, 363, 405].map((x) => (
        <circle cx={x} cy={267} fill="#b9ddfa" key={x} r={5} />
      ))}
    </Edge>
  </>
)

const House = ({ roof }: { roof: string }) => (
  <g>
    <path d="M0 49 44 3 88 49v65H0Z" fill="#ffe1ae" />
    <path d="M88 49h47v65H88Z" fill="#c28970" />
    <path d="M-9 53 44 0h53l48 53H83L44 14 5 53Z" fill={roof} />
    <path d="M13 60h14v19H13zm47 0h14v19H60zM35 83h18v31H35Z" fill="#264562" />
    <path d="M99 62h11v18H99zm18 0h11v18h-11Z" fill="#ffdd89" />
  </g>
)
export const Town = () => (
  <>
    <Hills />
    <Edge>
      <circle cx="87" cy="147" fill="#ffca77" r="77" />
      <g transform="translate(19 160)">
        <House roof="#cf5c40" />
      </g>
      <g transform="translate(137 208) scale(.8)">
        <House roof="#3566b9" />
      </g>
      <path d="M0 248 112 270 207 285 375 380H0Z" fill="var(--sp-pine)" />
      <g className="ps-chat">
        <path
          d="M146 39h102q19 0 19 19v44q0 19-19 19h-60l-32 26v-26h-10q-19 0-19-19V58q0-19 19-19Z"
          fill="#3576db"
        />
        {[0, 1, 2].map((i) => (
          <circle
            className="sp-typing"
            cx={166 + 31 * i}
            cy="80"
            fill="white"
            key={i}
            r="8"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </g>
    </Edge>
    <Edge pet={{ action: 'heart', state: 'hello', x: 344, y: 259 }} right>
      <g color="var(--sp-wood)" transform="translate(313 52)">
        <Gulls />
      </g>
      <g transform="translate(153 178)">
        <House roof="#27897c" />
      </g>
      <path d="M76 380 205 287 302 259 440 253V380Z" fill="var(--sp-pine)" />
      <g className="ps-reaction">
        <path
          d="M192 60h82q19 0 19 19v48q0 19-19 19h-6v23l-30-23h-46q-19 0-19-19V79q0-19 19-19Z"
          fill="#fff8eb"
        />
        <path
          d="M233 128 209 104c-16-18 10-37 24-18 14-19 40 0 24 18Z"
          fill="#ef5e58"
        />
      </g>
    </Edge>
  </>
)

const Lines = () => (
  <path d="M0 0h88M0 15h80M0 30h89M0 45h56" stroke="#647899" strokeWidth="5" />
)
export const Newsroom = () => (
  <>
    <Horizon>
      <path
        d="M0 183 122 163 280 250 570 278 746 239 947 291 1151 251 1340 196 1600 160V380H0Z"
        fill="#ed9764"
        opacity=".56"
      />
      <path
        d="M0 242 220 269 500 337 938 311 1376 239 1600 210V380H0Z"
        fill="#b06559"
      />
      <path
        d="M0 282 388 342 840 369 1296 300 1600 262V380H0Z"
        fill="var(--sp-pine)"
      />
    </Horizon>
    <Edge>
      <circle cx="105" cy="141" fill="#ffdb83" r="91" />
      <g color="#9b5b54" transform="translate(260 57)">
        <Gulls />
      </g>
      <g transform="translate(65 139) rotate(-8)">
        <path d="M0 0h144v165H0Z" fill="#fff7df" />
        <path d="M20 22h71v12H20Z" fill="#ba5940" />
        <g transform="translate(20 55)">
          <Lines />
        </g>
        <path
          className="ps-ink"
          d="M20 128q32-17 64-4l-3 5q-29-7-61 1Z"
          fill="#26548d"
        />
      </g>
      <g className="ps-pen">
        <path d="m158 221 74-139 25 14-75 138Z" fill="#284c7a" />
        <path
          d="m158 221 24 13-27 19ZM226 93l6-11 25 14-6 11Z"
          fill="#ffb444"
        />
        <path d="m159 240 7 4-11 9Z" fill="#17345a" />
      </g>
      <path d="M0 268 205 291 337 380H0Z" fill="var(--sp-pine)" />
    </Edge>
    <Edge
      pet={{
        action: 'first_story',
        state: 'coding',
        x: 359,
        y: 261,
      }}
      right
    >
      <Stars />
      <path d="M120 159h183v24H120Z" fill="#273c58" />
      <g className="ps-sheet-up">
        <path d="M145 60h130v122H145Z" fill="#fff8e9" />
        <path d="M163 76h52v10h-52Z" fill="#e36b48" />
        <g transform="translate(163 103)">
          <Lines />
        </g>
      </g>
      <path d="M124 170h166l16 81H107Z" fill="#23847d" />
      <path d="M130 182h155l33 62H98Z" fill="#4fc1aa" />
      <path d="M98 244h220v20H98Z" fill="#184360" />
      {[0, 1, 2].map((row) => (
        <g
          key={row}
          transform={`translate(${146 - row * 6} ${196 + 17 * row})`}
        >
          {Array.from({ length: 8 + row }, (_, i) => (
            <circle
              className="ps-key"
              cx={i * 16}
              fill="#fff4d2"
              key={i}
              r="5.5"
              style={{ animationDelay: `${(i * 3 + row) * -0.11}s` }}
            />
          ))}
        </g>
      ))}
      <path d="M57 380 135 261H440V380Z" fill="var(--sp-pine)" />
    </Edge>
  </>
)
