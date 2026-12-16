import {
  Backdrop,
  Edge,
  Gulls,
  Horizon,
  Stars,
} from '@/site/marketing/backdrop'

import type { SolutionSlug } from '../catalog'

import { Reviewer } from './reviewer'

const Pines = () => (
  <g>
    {Array.from({ length: 14 }, (_, i) => (
      <path
        d="M0 0-13 34-7 32-19 59-11 56-23 84H23L11 56 19 59 7 32 13 34Z"
        key={i}
        transform={`translate(${i * 22} ${136 + 11 * i - ((i * 37) % 57)}) scale(${2.6 - i * 0.14})`}
      />
    ))}
  </g>
)

const ReviewStation = () => (
  <>
    <Horizon>
      <path
        d="M0 174H168V131H245V219H393V171H457V209H506V145H572V195H658V229H777V181H859V214H972V160H1040V188H1139V138H1184V206H1305V169H1450V105H1517V185H1600V380H0Z"
        fill="#86b5eb"
      />
      <path
        d="M0 183H320V239H438V201H489V229H529V260H636V223H700V273H870V245H923V208H995V254H1101V211H1179V232H1234V183H1375V260H1600V380H0Z"
        fill="#5287cb"
      />
      <path
        d="M0 243 372 315 549 272 802 324 1088 263 1240 298 1600 241V380H0Z"
        fill="#2c5997"
      />
      <path
        d="M414 188h22m87-22h30m-30 14h30m438 1h29m127-24h25m-25 16h25M650 238h39m249-15h38"
        stroke="#ffdfa1"
        strokeDasharray="9 5"
        strokeWidth="6"
      />
    </Horizon>
    <Edge>
      <Stars />
      <Reviewer />
    </Edge>
    <Edge
      pet={{
        action: 'scan_post',
        state: 'coding',
        x: 358,
        y: 320,
      }}
      right
    >
      <Stars />
      <Reviewer flagged />
    </Edge>
  </>
)

const Castle = () => (
  <>
    <Horizon>
      <path
        d="M0 189 202 118 412 224 593 188 738 260 1128 156 1295 215 1600 102V380H0Z"
        fill="#79b5cb"
      />
      <path
        d="M0 110 208 205 238 196 511 284 928 274 1163 225 1300 246 1600 162V380H0Z"
        fill="#427e9f"
      />
      <path
        d="M0 263 250 235 648 340 1180 286 1600 218V380H0Z"
        fill="#254f73"
      />
    </Horizon>
    <Edge>
      <Stars />
      <path d="M264 28a73 73 0 1 0 60 113A85 85 0 0 1 264 28Z" fill="#fff4c2" />
      <path d="M0 213 172 295 281 315 433 380H0Z" fill="#153d55" />
      <g fill="#10324e">
        <Pines />
      </g>
    </Edge>
    <Edge
      pet={{
        action: 'unlock_castle',
        state: 'searching',
        x: 315,
        y: 244,
      }}
      right
    >
      <Stars />
      <path d="M68 326V216H228V112H288V216H440V343Z" fill="#233e64" />
      <path d="M120 293V171H324V282ZM236 112H261V220H236Z" fill="#36678a" />
      <path
        d="M218 118 258 26 298 118ZM119 175H305L263 125H153Z"
        fill="#14345a"
      />
      <path d="M258 26V0H261V26Z" fill="#ef7243" />
      <path className="sp-banner" d="M258 0L311 9 258 18Z" fill="#ef7243" />
      {[110, 194, 365].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 1 ? 101 : 144})`}>
          <path d="M-25 16H25V144H-25Z" fill="#224774" />
          <path d="M-25 16H2V144H-25Z" fill="#417ea0" />
          <path d="M-36 20 0-58 36 20Z" fill="#102c50" />
          <path d="M-36 20 0-58-5 20Z" fill="#1e5074" />
          <path
            className="sp-lantern"
            d="M-9 61V45Q0 24 9 45V61ZM-10 89H9V110H-10Z"
            style={{ animationDelay: `${i * 1.8}s` }}
          />
        </g>
      ))}
      <path
        d="M0 380 36 311 81 283 102 251 195 230 324 244 440 215V380Z"
        fill="#133151"
      />
      <path
        d="M127 380 205 291 246 286 289 244 331 244 440 224V380Z"
        fill="#09233c"
      />
      <path d="M254 73h8v24h-8z" fill="#ffc16b" />
      <path d="M221 233V177A41 41 0 0 1 303 177V242Z" fill="#0c2647" />
      <path d="M231 234V178A31 31 0 0 1 293 178V241Z" fill="#275b7b" />
      <path
        d="M262 149V237M241 190V231M282 190V239"
        stroke="#173754"
        strokeWidth="5"
      />
      <g transform="translate(261 178)">
        <path
          className="sp-shackle"
          d="M-19 1V-17A19 19 0 0 1 19-17V12"
          fill="none"
          stroke="#fff4bd"
          strokeWidth="10"
        />
        <path d="M-32-3H32V13Q30 34 0 47Q-30 34-32 13Z" fill="#ffb24d" />
        <path d="M-32-3H0V47Q-30 34-32 13Z" fill="#ffdf81" />
        <path d="M-4 18a8 8 0 1 1 8 0l3 11H-7Z" fill="#173754" />
      </g>
    </Edge>
  </>
)

const ReportDesk = () => (
  <>
    <Horizon>
      <path
        d="M0 176Q219 128 498 227T1007 217T1600 156V380H0Z"
        fill="#ecac61"
      />
      <path
        d="M0 245Q288 183 672 242T1172 236Q1360 176 1600 216V380H0Z"
        fill="#ce7250"
      />
      <path
        d="M0 232Q396 258 664 335Q1130 251 1600 224V380H0Z"
        fill="#964552"
      />
      <path
        d="M0 345Q446 189 909 333Q1374 274 1600 313V380H0Z"
        fill="#542d48"
      />
    </Horizon>
    <Edge
      pet={{
        action: 'sort_reports',
        state: 'thinking',
        x: 60,
        y: 259,
      }}
    >
      <circle cx="238" cy="147" fill="#ffe59a" r="118" />
      <path d="M144 269V195H166V269M271 258V199H293V258" fill="#713544" />
      <g transform="translate(98 141)">
        <g className="sp-report">
          <g transform="rotate(-12 56 0)">
            <g className="sp-sort">
              <path
                d="M0-51Q0-60 12-60H94Q106-60 106-48V3Q106 15 94 15H42L19 34V15H12Q0 15 0 3Z"
                fill="#fff3cd"
              />
              <path
                d="M21-38H81M21-21H65M21-5H44"
                stroke="#ac6343"
                strokeLinecap="round"
                strokeWidth="7"
              />
              <circle
                cx="89"
                cy="-49"
                fill="#158579"
                r="26"
                stroke="#fff4cf"
                strokeWidth="5"
              />
              <path
                d="M77-49 86-40 101-57"
                fill="none"
                stroke="#fff4cf"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="6"
              />
            </g>
          </g>
        </g>
      </g>
      <g transform="translate(226 108) rotate(12 50 0)">
        <g className="sp-report">
          <g className="sp-sort" style={{ animationDelay: '-3s' }}>
            <path
              d="M0-48Q0-58 10-58H90Q100-58 100-48V9Q100 19 90 19H80V38L57 19H10Q0 19 0 9Z"
              fill="#fff3cd"
            />
            <path
              d="M20-35H79M20-17H65M20 0H44"
              stroke="#ab6245"
              strokeLinecap="round"
              strokeWidth="7"
            />
            <circle
              cx="82"
              cy="-45"
              fill="#d9422e"
              r="26"
              stroke="#fff4cf"
              strokeWidth="5"
            />
            <path
              d="M72-28V-58Q80-65 86-58T96-59V-43Q91-37 84-42T76-42V-28Z"
              fill="#fff4cf"
            />
          </g>
        </g>
      </g>
      {['#177573', '#bb413a'].map((color, i) => (
        <g key={color} transform={`translate(${94 + i * 128} 161)`}>
          <path d="M0 17 10 0H107L117 17Z" fill="#50293b" />
          <path d="M0 17H34L42 30H75L83 17H117V64H0Z" fill={color} />
          <path d="M0 55H117V64H0Z" fill="#50293b" opacity=".42" />
          <rect fill="#fee6ad" height="8" rx="4" width="46" x="36" y="39" />
        </g>
      ))}
      <path d="M0 252Q172 280 295 243L414 380H0Z" fill="#64304a" />
      <path d="M0 280Q160 283 354 380H0Z" fill="#39243c" />
      {Array.from({ length: 27 }, (_, i) => (
        <path
          d="M0 20V-19Q-20-42 0-63Q20-42 0-19Z"
          fill="#39243c"
          key={i}
          transform={`translate(${i * 9} ${282 + i * 3}) scale(${0.55 + ((i * 13) % 17) / 28}) rotate(-14)`}
        />
      ))}
    </Edge>
    <Edge right>
      <g color="#914b4a" transform="translate(184 86)">
        <Gulls />
      </g>
      <path d="M0 380Q234 252 440 266V380Z" fill="#763047" />
      {[166, 224, 269, 382, 433].map((x, i) => (
        <g
          key={x}
          transform={`translate(${x} ${304 - i * 9}) scale(${0.6 + (i % 3) * 0.26})`}
        >
          <path d="M-6 0H6V-98H-6Z" fill="#462741" />
          <path
            d="M0-34C-91-30-10-196 0-200 20-180 88-29 0-34"
            fill="#ab4541"
          />
          <path d="M0-34C88-29 20-180 0-200L10-97Z" fill="#763147" />
        </g>
      ))}
      <path d="M54 380Q194 302 440 268V380Z" fill="#462741" />
      <path
        d="M108 380Q204 349 440 301M234 380L440 329M342 380L440 358"
        stroke="#ca6242"
        strokeWidth="10"
      />
    </Edge>
  </>
)

const Spaceport = () => (
  <>
    <Horizon>
      <path
        d="M0 191Q260 228 516 207T996 240Q1333 182 1600 207V380H0Z"
        fill="#8da8e2"
      />
      <path
        d="M0 265Q350 190 673 289T1240 248Q1460 200 1600 273V380H0Z"
        fill="#5277c6"
      />
      <path
        d="M0 295Q240 217 752 333Q1260 235 1600 289V380H0Z"
        fill="#203d81"
      />
    </Horizon>
    <Edge>
      <Stars />
      <path
        d="M191 138a40 40 0 0 1-8-79 58 58 0 0 1 111 4 38 38 0 1 1 0 75Z"
        fill="#fbf8eb"
      />
      <path
        className="sp-upload"
        d="M214 78 239 53 264 78M239 56V110"
        fill="none"
        stroke="#3568c1"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="11"
      />
      <path
        d="M183 138H294A38 38 0 0 0 332 100Q315 125 288 125H161Z"
        fill="#bed6f9"
      />
      <path
        d="M239 150V267L311 354"
        stroke="#214b96"
        strokeDasharray="8 8"
        strokeWidth="9"
      />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(170 ${162 + i * 34})`}>
          <rect fill="#172f64" height="31" rx="6" width="138" />
          <path
            d="M10 15H86"
            stroke="#5581c1"
            strokeDasharray="4 5"
            strokeWidth="13"
          />
          <circle cx="103" cy="15" fill="#ffb65c" r="5" />
          <circle
            className="sp-status"
            cx="121"
            cy="15"
            fill="#65edd2"
            r="5"
            style={{ animationDelay: `${-i * 0.3}s` }}
          />
        </g>
      ))}
      <path
        d="M0 264 46 239 129 273 204 281 304 350 437 380H0Z"
        fill="#132953"
      />
      <path
        d="M34 198Q87 182 137 107Q152 224 34 198ZM101 199 73 267H131L112 193Z"
        fill="#223766"
      />
      <path d="M51 130 106 174" stroke="#243053" strokeWidth="5" />
      <circle cx="51" cy="130" fill="#ffad68" r="9" />
    </Edge>
    <Edge
      pet={{ action: 'launch_rocket', state: 'building', x: 343, y: 272 }}
      right
    >
      <Stars />
      <path
        d="M276 263V106H306V263M213 121H296M214 177H296M278 110 305 156 278 201 305 246"
        fill="none"
        stroke="#17336b"
        strokeWidth="9"
      />
      <g className="sp-rocket">
        <path
          d="M199 144 150 202V239L211 210 268 239V202L227 144Z"
          fill="#ec6543"
        />
        <path d="M185 199Q162 106 209 36Q255 106 232 199Z" fill="#fff6de" />
        <path d="M209 36Q255 106 232 199H210Z" fill="#b9cff5" />
        <path
          d="M209 36Q189 62 183 91H235Q228 59 209 36ZM179 169H239L236 184H182Z"
          fill="#ff7146"
        />
        <circle
          cx="209"
          cy="122"
          fill="#21498a"
          r="17"
          stroke="white"
          strokeWidth="5"
        />
        <path d="M190 200H228L233 213H186Z" fill="#102655" />
        <path
          className="sp-flame"
          d="M189 215 209 292 230 215Z"
          fill="#ffca59"
        />
      </g>
      <path d="M121 254H332V279L440 235V380H0L121 297Z" fill="#112757" />
      <path
        d="M136 254H311M156 268H295"
        stroke="#ef9a56"
        strokeDasharray="22 8"
        strokeWidth="5"
      />
      <path d="M106 380 176 324 300 311 375 269 440 270V380Z" fill="#091c41" />
    </Edge>
  </>
)

const Water = ({ sunset = false }: { sunset?: boolean }) => (
  <Horizon>
    <path
      d="M0 166 171 201 328 171 459 229 661 188 856 238 1160 173 1212 184 1360 142 1600 183V310H0Z"
      fill={sunset ? '#db8e78' : '#78bebd'}
    />
    <path
      d="M0 236 248 192 320 214 479 225 605 259 1046 252 1183 233 1231 218 1382 229 1600 174V302H0Z"
      fill={sunset ? '#955875' : '#3c969e'}
    />
    <path d="M0 258H1600V380H0Z" fill={sunset ? '#314875' : '#146381'} />
    <g className="sp-ripples">
      {Array.from({ length: 44 }, (_, i) => (
        <path
          d={`M${(i * 211) % 1600} ${264 + ((i * 29) % 113)}h${((i * 37) % 95) + 19}`}
          key={i}
          opacity=".58"
          stroke={sunset ? '#ffbf90' : '#88dccc'}
          strokeLinecap="round"
          strokeWidth={2 + (i % 3)}
        />
      ))}
    </g>
  </Horizon>
)

const Houses = ({ offset = 0 }: { offset?: number }) => (
  <g transform={`translate(${offset} 0)`}>
    {[
      '#f5c46e',
      '#e47b58',
      '#e8f4ce',
      '#c25445',
      '#ffc781',
      '#e27953',
      '#fff2c4',
    ].map((hue, i) => (
      <g key={hue} transform={`translate(${i * 46} ${255 - ((i * 23) % 84)})`}>
        <path d="M0 0V-95L24-126 48-95V0Z" fill={hue} />
        <path d="M24-126 48-95V0H24Z" fill="#192d50" opacity=".18" />
        <path d="M-5-95 24-132 53-95H46L24-120 2-95Z" fill="#193953" />
        <path
          d="M10-84h9v16h-9zM30-84h9v16h-9zM10-56h9v16h-9zM30-56h9v16h-9zM17 0V-29H32V0Z"
          fill="#225171"
        />
      </g>
    ))}
  </g>
)

const Harbor = () => (
  <>
    <Water />
    <Edge
      pet={{
        action: 'boat_heart',
        state: 'hello',
        x: 158,
        y: 308,
      }}
    >
      <circle cx="279" cy="145" fill="#ffda86" r="85" />
      <g transform="translate(171 83) rotate(-8)">
        <path
          d="M-41-38H43A36 36 0 0 1 43 34H-6L-38 55-32 34H-41A36 36 0 0 1-41-38Z"
          fill="#fff9db"
        />
        <circle cx="-38" cy="-2" fill="#158986" r="26" />
        <path
          d="M-57 14Q-54 2-38 2T-19 14Q-38 34-57 14M-38 0a10 10 0 1 0 0-20 10 10 0 1 0 0 20"
          fill="#fff9db"
        />
        <path
          d="M4-8H51M4 7H36"
          stroke="#226974"
          strokeLinecap="round"
          strokeWidth="7"
        />
      </g>
      <path d="M0 209Q195 177 362 257L0 267Z" fill="#176176" />
      <g transform="translate(-56 66) scale(.73)">
        <Houses />
      </g>
      <path d="M0 219 218 235 286 257 0 276Z" fill="#133a5b" />
      <g className="sp-boat">
        <path d="M65 306 251 306 222 335H89Z" fill="#ef6941" />
        <path d="M80 323H234L222 335H89Z" fill="#0b284a" />
        <path d="M106 304V218M59 342H229" stroke="#fff4cc" strokeWidth="5" />
        <path
          className="sp-pennant"
          d="M109 218 198 236 109 254Z"
          fill="#f45336"
        />
        <path d="M118 223 142 235 118 245Z" fill="#fff3c9" />
      </g>
      <g transform="translate(250 192)">
        <g className="sp-reply">
          <path d="M-10 26-38 42-32 13A37 37 0 1 1-10 26Z" fill="#fff9db" />
          <path d="M0 13C-53-20-10-37 0-18 10-37 53-20 0 13Z" fill="#e24f42" />
        </g>
      </g>
    </Edge>
    <Edge right>
      <path d="M69 256 193 169 326 166 440 96V263Z" fill="#1e6e72" />
      <Houses offset={125} />
      <g transform="translate(192 69) rotate(7)">
        <path
          d="M-29-31H29A31 31 0 0 1 29 31H24L32 51 3 31H-29A31 31 0 0 1-29-31Z"
          fill="#145473"
        />
        {[-24, 0, 24].map((x, i) => (
          <circle
            className="sp-typing"
            cx={x}
            fill="#fff4cc"
            key={x}
            r="7"
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </g>
      <path d="M46 263 196 218 440 180V260L178 280Z" fill="#23506b" />
      <path
        d="M78 266Q219 143 440 198V380H320Q390 216 201 270L111 284Z"
        fill="#11354e"
      />
      <path d="M249 341 289 326 440 307V380H205Z" fill="#0d2940" />
      <path
        d="M200 225 226 154 244 218M385 194 415 85 439 194"
        fill="#144d50"
      />
    </Edge>
  </>
)

const Beacon = () => (
  <>
    <Water sunset />
    <Edge>
      <circle cx="152" cy="180" fill="#ffda84" r="101" />
      <g color="#76465d" transform="translate(228 61)">
        <Gulls />
      </g>
      <path d="M0 135 85 220 119 231 153 261 92 275 0 269Z" fill="#58395e" />
      <path d="M0 206 70 281 102 303 219 336 285 380H0Z" fill="#242a50" />
      <g transform="translate(171 194) rotate(-6)">
        <path
          d="M-103-52Q-42-63 0-26Q42-63 103-52V57Q42 47 0 77Q-42 47-103 57Z"
          fill="#1e3155"
        />
        <path
          d="M-94-60Q-38-68 0-33Q38-68 94-60V46Q42 36 0 67Q-42 36-94 46Z"
          fill="#ffdb9c"
        />
        <path d="M-85-73Q-28-70 0-33V59Q-27 31-85 26Z" fill="#fff8d9" />
        <path d="M85-73Q28-70 0-33V59Q27 31 85 26Z" fill="#fff1cd" />
        <path
          d="M-67-46Q-43-42-21-26M-67-26Q-43-22-21-6M-67-6Q-43-2-29 8M21-26Q43-42 67-46M21-6Q43-22 67-26M21 14Q43-2 67-6"
          fill="none"
          stroke="#ca845d"
          strokeLinecap="round"
          strokeWidth="6"
        />
        <path d="M33-60 55-69V-14L44-19 33-5Z" fill="#dc4736" />
        <g transform="translate(73 21)">
          <g className="sp-lens">
            <path
              d="M27 27 66 66"
              stroke="#1b2c51"
              strokeLinecap="round"
              strokeWidth="18"
            />
            <circle
              fill="#87cfdf"
              fillOpacity=".58"
              r="39"
              stroke="#293b61"
              strokeWidth="10"
            />
            <path
              d="M-25-5Q-21-21-7-24"
              fill="none"
              stroke="white"
              strokeLinecap="round"
              strokeWidth="7"
            />
          </g>
        </g>
      </g>
    </Edge>
    <Edge
      pet={{
        action: 'lighthouse',
        state: 'searching',
        x: 318,
        y: 263,
      }}
      right
    >
      <defs>
        <linearGradient id="sp-lighthouse">
          <stop stopColor="#fff3bc" stopOpacity="0" />
          <stop offset="1" stopColor="#fff3bc" />
        </linearGradient>
      </defs>
      <path
        className="sp-beam"
        d="M208 93 -90 98 -84 194Z"
        fill="url(#sp-lighthouse)"
      />
      <path d="M185 102H231L257 275H160Z" fill="#fff1d0" />
      <path
        d="M176 163H240L246 198H170ZM166 232H250L257 275H160Z"
        fill="#d94a35"
      />
      <path d="M208 102H231L257 275H208Z" fill="#4a3459" opacity=".28" />
      <path
        d="M166 107H250L242 126H174ZM181 75 208 51 236 75V109H181ZM200 144H214V161H200ZM200 208H214V225H200Z"
        fill="#243052"
      />
      <path d="M195 81H222V104H195Z" fill="#ffd675" />
      <path
        d="M0 380 73 322 145 300 154 265 325 258 440 227V380Z"
        fill="#443359"
      />
      <path d="M59 380 211 328 248 278 346 270 440 230V380Z" fill="#182647" />
      <path d="M358 274 389 145 421 274M388 285 440 108V285Z" fill="#192948" />
    </Edge>
  </>
)

const Balloon = ({ color }: { color: string }) => (
  <>
    <path
      d="M-29 85-17 119H17L29 85"
      fill="none"
      stroke="#7f4154"
      strokeWidth="4"
    />
    <path d="M-19 115H19L15 138H-15Z" fill="#884755" />
    <path d="M-24 95C-200-112 200-112 24 95Z" fill={color} />
    <path d="M-13 95C-106-112 106-112 13 95Z" fill="#ffeac3" />
    <path d="M-5 95C-36-112 36-112 5 95Z" fill={color} />
    <path d="M0-60C76-60 105-5 24 95H0Z" fill="#50315f" opacity=".13" />
  </>
)

const Festival = () => (
  <>
    <Horizon>
      <path
        d="M0 198Q254 137 565 241T1051 218Q1410 98 1600 244V380H0Z"
        fill="#e69a9a"
      />
      <path d="M0 256Q407 183 764 293T1600 205V380H0Z" fill="#9d526a" />
      <path d="M0 284Q290 361 664 315T1600 265V380H0Z" fill="#5a385c" />
    </Horizon>
    <Edge>
      <circle cx="248" cy="152" fill="#ffe292" r="84" />
      <path d="M0 380V303H283L440 380Z" fill="#3a2a4b" />
      <path d="M34 330V217H271V330Z" fill="#f7c589" />
      <path
        d="M90 330V210H118V330ZM192 330V210H220V330ZM246 330V210H271V330ZM35 330V210H61V330Z"
        fill="#e15b56"
      />
      <path d="M12 222Q111 184 153 84Q186 169 294 222Z" fill="#ffefc0" />
      <path
        d="M12 222Q111 184 153 84Q113 166 68 222ZM115 222 153 84 190 222ZM294 222Q186 169 153 84Q192 176 238 222Z"
        fill="#e14e58"
      />
      <path d="M121 330Q148 291 153 222Q159 290 188 330Z" fill="#582d50" />
      <path d="M151 94V42H155V94Z" fill="#cb334b" />
      <path className="sp-banner" d="M151 42L214 54 151 69Z" fill="#cb334b" />
      <path d="M0 333 97 312 275 330 383 380H0Z" fill="#402945" />
    </Edge>
    <Edge
      pet={{
        action: 'lanterns',
        state: 'music',
        x: 296,
        y: 293,
      }}
      right
    >
      <g transform="translate(253 111) rotate(-14)">
        <g className="sp-ticket">
          <g className="sp-pass">
            <path
              d="M-98-55H98V-15a15 15 0 0 0 0 30V55H-98V15a15 15 0 0 0 0-30Z"
              fill="#ffd46a"
              stroke="#913946"
              strokeLinejoin="round"
              strokeWidth="7"
            />
            <path
              d="M-81-41H81V-23Q63 0 81 23V41H-81V23Q-63 0-81-23Z"
              fill="none"
              stroke="#d57b40"
              strokeWidth="4"
            />
            <path
              d="M39-55V55"
              stroke="#933f46"
              strokeDasharray="7 6"
              strokeWidth="4"
            />
            <path
              d="M-16-33-6-11 19-9 0 8 6 31-16 19-38 31-32 8-51-9-26-11Z"
              fill="#b53a45"
            />
            <path
              d="M51-25H64M51-11H64M51 3H64M51 17H64"
              stroke="#913946"
              strokeWidth="7"
            />
          </g>
        </g>
      </g>
      <g transform="translate(71 174) scale(.46)">
        <g className="sp-balloon">
          <Balloon color="#1e7991" />
        </g>
      </g>
      <path d="M0 380Q201 262 440 298V380Z" fill="#402945" />
      <path
        d="M137 340V239M397 314V139M440 119Q268 246 137 239Q55 254-10 241"
        fill="none"
        stroke="#622f46"
        strokeWidth="5"
      />
      {Array.from({ length: 11 }, (_, i) => (
        <circle
          className="sp-bulb"
          cx={112 + i * 29}
          cy={254 - i * i * 0.96}
          fill="#ffdfa1"
          key={i}
          r="7"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
    </Edge>
  </>
)

const Peaks = ({ warm = false }: { warm?: boolean }) => (
  <Horizon>
    <path
      d="M0 204 225 71 462 215 524 179 671 246 910 170 1138 227 1315 79 1600 183V380H0Z"
      fill={warm ? '#edad86' : '#7da8d3'}
    />
    <path
      d="M138 122 225 71 311 123 265 113 252 137 216 110 190 139 184 116ZM1244 138 1315 79 1441 125 1349 116 1356 139 1309 113 1287 150 1286 127Z"
      fill="#fff3d4"
    />
    <path
      d="M0 101 320 256 437 216 712 315 992 229 1116 261 1416 156 1600 207V380H0Z"
      fill={warm ? '#b4645c' : '#3c70a2'}
    />
    <path
      d="M0 293 294 234 716 356 1200 255 1440 237 1600 143V380H0Z"
      fill={warm ? '#673450' : '#1d436d'}
    />
  </Horizon>
)

const Guild = () => (
  <>
    <Peaks warm />
    <Edge>
      <circle cx="185" cy="150" fill="#ffda91" r="111" />
      <path d="M0 303 365 359 440 380H0Z" fill="#3c2239" />
      <path
        d="M78 260V115H128V260M218 260V115H268V260M120 262V152H227V262"
        fill="#643553"
      />
      {[103, 243].map((x) => (
        <g key={x} transform={`translate(${x} 122)`}>
          <path d="M-39 0 0-87 39 0Z" fill="#332641" />
          <path d="M0-87V0H39Z" fill="#4a2d49" />
          <path d="M-7 16h14v22H-7ZM-7 62h14v22H-7Z" fill="#ffcb75" />
        </g>
      ))}
      <path d="M144 270V218Q173 175 202 218V270Z" fill="#281d39" />
      <path
        d="M134 126H211V156L173 190 134 156Z"
        fill="#ca4140"
        stroke="#f6b04c"
        strokeWidth="5"
      />
      <path
        d="M150 140 163 148 173 132 183 148 196 140 188 161H158Z"
        fill="#ffda91"
      />
      <path d="M0 227 247 249 394 380H0Z" fill="#3c2239" />
    </Edge>
    <Edge
      pet={{
        action: 'guild_banner',
        state: 'hello',
        x: 316,
        y: 259,
      }}
      right
    >
      <path d="M0 380 107 294 179 250 331 259 440 195V380Z" fill="#47233b" />
      <path d="M107 380 284 302 440 231V380Z" fill="#2b1c36" />
      <path d="M243 259V42" stroke="#45223d" strokeWidth="9" />
      <circle cx="243" cy="41" fill="#ffca63" r="10" />
      <g className="sp-standard">
        <g className="sp-banner">
          <path d="M239 95H84L121 147 84 200H239Z" fill="#bd3338" />
          <path
            d="M239 108H111L138 147 111 188H239"
            fill="none"
            stroke="#ffb448"
            strokeWidth="5"
          />
          <path
            d="M184 116 193 139 215 147 193 155 184 178 175 155 153 147 175 139Z"
            fill="#ffdf84"
          />
        </g>
      </g>
    </Edge>
  </>
)

const Project = () => (
  <>
    <Peaks />
    <Edge>
      <Stars />
      <path d="M0 231 233 294 396 380H0Z" fill="#102c50" />
      <g transform="translate(181 135) rotate(-8)">
        <g className="sp-ticket">
          <rect
            fill="#122d54"
            height="160"
            rx="18"
            width="228"
            x="-114"
            y="-75"
          />
          <path
            d="M-114-42H114V-58Q114-75 96-75H-96Q-114-75-114-57Z"
            fill="#32558e"
          />
          {['#ff8257', '#ffcf69', '#6de5c8'].map((h, i) => (
            <circle cx={-91 + i * 20} cy="-58" fill={h} key={h} r="6" />
          ))}
          <path
            d="M-44-11-76 21-44 51M44-11 76 21 44 51"
            fill="none"
            stroke="#99e9ff"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="13"
          />
          <path
            d="M14-18-14 59"
            stroke="#ffbb61"
            strokeLinecap="round"
            strokeWidth="12"
          />
        </g>
      </g>
    </Edge>
    <Edge
      pet={{
        action: 'merge_branch',
        state: 'coding',
        x: 323,
        y: 261,
      }}
      right
    >
      <Stars />
      <path d="M0 380 182 254 310 262 440 209V380Z" fill="#123654" />
      <path
        d="M189 224V46M189 185C189 127 295 165 295 95"
        fill="none"
        stroke="#20416c"
        strokeWidth="16"
      />
      <path
        className="sp-merge"
        d="M295 95C295 33 189 100 189 46"
        fill="none"
        stroke="#188a7c"
        strokeWidth="16"
      />
      {[
        [189, 46],
        [189, 221],
        [295, 95],
      ].map(([x, y], i) => (
        <circle
          cx={x}
          cy={y}
          fill={i === 2 ? '#ffbb61' : '#6de5c8'}
          key={y}
          r="23"
          stroke="#18345b"
          strokeWidth="10"
        />
      ))}
      <g transform="translate(189 221)">
        <circle className="sp-commit" fill="#fff3bc" r="10" />
      </g>
    </Edge>
  </>
)

const Newsroom = () => (
  <>
    <Water sunset />
    <Edge>
      <circle cx="168" cy="131" fill="#ffdc8d" r="107" />
      <g transform="translate(198 140) rotate(-10)">
        <g className="sp-ticket">
          <rect
            fill="#93455c"
            height="193"
            rx="9"
            width="190"
            x="-98"
            y="-89"
          />
          <rect
            fill="#fff2d6"
            height="189"
            rx="9"
            width="192"
            x="-90"
            y="-95"
          />
          <path d="M-71-75H83V-49H-71Z" fill="#233757" />
          <path d="M-71-34H0V26H-71Z" fill="#ec8652" />
          <path d="M-71 26-38-16 0 26Z" fill="#275f79" />
          <path
            d="M17-29H82M17-9H82M17 11H62M-71 45H82M-71 65H62"
            stroke="#865563"
            strokeWidth="8"
          />
        </g>
      </g>
      <path d="M0 206 146 297 375 380H0Z" fill="#392846" />
    </Edge>
    <Edge
      pet={{
        action: 'send_edition',
        state: 'coffee',
        x: 323,
        y: 255,
      }}
      right
    >
      <g transform="translate(150 112)">
        <g className="sp-edition">
          <path d="M-98-44 110 0-79 62-48 12Z" fill="#fff8d8" />
          <path d="M-79 62-48 12 110 0-34 25Z" fill="#e8864c" />
          <path d="M-34 25-32 58 110 0Z" fill="#ffc474" />
        </g>
      </g>
      <g transform="translate(90 70) scale(.8)">
        <Houses offset={175} />
      </g>
      <path d="M0 380 159 275 347 249 440 216V380Z" fill="#3e3251" />
    </Edge>
  </>
)

const Overview = () => (
  <>
    <Peaks />
    <Edge>
      <circle cx="181" cy="146" fill="#ffca78" r="95" />
      <g color="#255580" transform="translate(214 49)">
        <Gulls />
      </g>
      <g fill="#14395b">
        <Pines />
      </g>
      <path d="M0 245 190 290 303 380H0Z" fill="#0c2847" />
    </Edge>
    <Edge
      pet={{
        action: 'balloon',
        state: 'hello',
        x: 342,
        y: 251,
      }}
      right
    >
      <g transform="translate(115 166) scale(.5)">
        <g className="sp-balloon">
          <Balloon color="#18778b" />
        </g>
      </g>
      <g transform="translate(240 121)">
        <g className="sp-standard">
          <g className="sp-balloon">
            <Balloon color="#e25439" />
          </g>
        </g>
      </g>
      <path d="M0 380 147 311 293 248 364 252 440 183V380Z" fill="#153e59" />
      <path d="M80 380 282 306 440 236V380Z" fill="#0c2847" />
    </Edge>
  </>
)

const scenes = {
  overview: Overview,
  'gaming-guild': Guild,
  'open-source-hub': Project,
  'multilingual-magazine': Newsroom,
  ai: ReviewStation,
  security: Castle,
  moderation: ReportDesk,
  deployment: Spaceport,
  members: Harbor,
  'help-center': Beacon,
  'membership-site': Festival,
}

export const Landscape = ({ id }: { id: 'overview' | SolutionSlug }) => {
  const Scene = scenes[id]
  return (
    <Backdrop>
      <Scene />
    </Backdrop>
  )
}
