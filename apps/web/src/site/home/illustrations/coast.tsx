import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'

const Ocean = () => (
  <svg aria-hidden preserveAspectRatio="none" viewBox="0 0 1600 490">
    <defs>
      <linearGradient
        gradientUnits="userSpaceOnUse"
        id="vn-tide"
        x1="0"
        x2="0"
        y1="348"
        y2="490"
      >
        <stop stopColor="#80cff5" />
        <stop offset=".5" stopColor="#3599de" />
        <stop offset="1" stopColor="#0d5bb0" />
      </linearGradient>
      <linearGradient id="vn-shine" x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#ffc681" />
        <stop offset="1" stopColor="#ff914e" />
      </linearGradient>
      <linearGradient id="vn-cape" x1=".7" x2=".2" y1="0" y2="1">
        <stop stopColor="#205f96" />
        <stop offset="1" stopColor="#061e51" />
      </linearGradient>
      <path d="M-17 0Q-5 -3 0 6Q5 -5 16 -7Q7 -1 0 10Q-6 3 -17 0" id="vn-gull" />
      <g id="vn-fir">
        <path d="M0 0L-8 26L-5 25L-12 40L-7 38L-15 58H15L8 38L12 40L6 25L9 26Z" />
        <path
          d="M0 0L0 58H15L8 38L12 40L6 25L9 26Z"
          fill="#041743"
          opacity=".38"
        />
      </g>
      <g id="vn-cabin">
        <path d="M0 17L15 0L30 17V34H0Z" fill="#fff5ce" />
        <path d="M30 17H62V34H30Z" fill="#9caec6" />
        <path d="M-4 18L15 -4H49L66 18H29L15 3L1 18Z" fill="#e75234" />
        <path
          d="M11 33V21H18V33ZM36 22H42V28H36ZM50 22H56V28H50Z"
          fill="#12396b"
        />
      </g>
    </defs>
    <circle
      className="harbor-sun"
      cx="370"
      cy="304"
      fill="url(#vn-shine)"
      r="95"
    />
    <g fill="#4a88be">
      <use href="#vn-gull" transform="translate(480 196) rotate(7)" />
      <use href="#vn-gull" transform="translate(514 217) scale(.63)" />
      <use
        href="#vn-gull"
        transform="translate(147 65) scale(1.25) rotate(-12)"
      />
      <use
        href="#vn-gull"
        transform="translate(202 105) scale(.85) rotate(14)"
      />
    </g>
    <path
      d="M0 119L126 165 241 242 257 239 360 301 452 315 568 332 710 339 864 323 883 325 962 305 1058 246 1108 226 1158 233 1234 191 1340 181 1600 12V360H0Z"
      fill="#afd2e7"
    />
    <path
      d="M0 183L108 192 172 237 265 253 302 295 368 307 394 321 540 338 738 347H1600V159L1490 147 1330 267 1245 263 1160 301 1135 298 1104 319 942 337 911 346 700 351 0 351Z"
      fill="#76aed3"
    />
    <path
      d="M0 221L126 242 164 287 250 300 299 335 436 351H0ZM1600 194L1265 290 1203 327 1089 347H1600Z"
      fill="#437eb2"
    />
    <path d="M0 348H1600V840H0Z" fill="url(#vn-tide)" />
    <g className="ripples" opacity=".8">
      {Array.from({ length: 146 }, (_, i) => (
        <path
          d={`M${(i * 289) % 1600} ${350 + ((i * 31) % 142)}h${8 + (i % 7) * 9}`}
          key={i}
          opacity={0.12 + (i % 6) / 9}
          stroke="#deffff"
          strokeWidth={(i % 3) + 1}
        />
      ))}
      <g className="sun-path">
        {Array.from({ length: 24 }, (_, i) => (
          <path
            d={`M${315 + ((i * 57) % 118)} ${350 + i * 6}h${18 + ((i * 11) % 56)}`}
            key={i}
            stroke="#fff4bd"
            strokeLinecap="round"
            strokeWidth={2 + (i % 4)}
          />
        ))}
      </g>
    </g>
    <g className="harbor-pines">
      <path d="M0 249L93 294 152 310 247 365 318 380H0Z" fill="#154779" />
      {Array.from({ length: 23 }, (_, i) => (
        <use
          fill="#154779"
          href="#vn-fir"
          key={i}
          transform={`translate(${i * 10} ${182 + i * 6.4 - ((i * 29) % 44)}) scale(${1.7 - i * 0.044})`}
        />
      ))}
    </g>
    <g className="harbor-cape">
      <g transform="translate(1348 130)">
        <path d="M-18 25L-39 155H35L17 25Z" fill="#f2f7fa" />
        <path d="M-22 49H20L25 84H-27ZM-32 119H30L35 155H-39Z" fill="#e25237" />
        <path d="M2 25H17L35 155H6Z" fill="#173559" opacity=".25" />
        <path
          d="M-28 15H27L20 27H-21ZM-19 -13L0 -29L19 -13Z M-15 -13H15V15H-15ZM-4 0H4V-42H-4ZM-4 93H4V105H-4ZM-3 54H4V65H-3Z"
          fill="#083565"
        />
        <path d="M-10 -9H10V9H-10Z" fill="#ffc756" />
        <path
          d="M-27 16V4H27V16M-22 4V16M22 4V16"
          fill="none"
          stroke="#09315d"
          strokeWidth="2"
        />
        <use href="#vn-cabin" x="30" y="118" />
        <use href="#vn-cabin" transform="translate(-84 128) scale(.8)" />
      </g>
      {Array.from({ length: 14 }, (_, i) => (
        <use
          fill="#104673"
          href="#vn-fir"
          key={i}
          transform={`translate(${1450 + i * 13} ${199 - i * 4 - ((i * 17) % 65)}) scale(${1.5 + i * 0.08})`}
        />
      ))}
      <path
        d="M1600 175L1516 218 1438 276 1260 278 1195 331 1147 350 1099 395 1032 413 1125 428 1306 422 1600 458Z"
        fill="url(#vn-cape)"
      />
      <path
        d="M1260 278H1420L1316 294 1245 353 1168 363 1147 350 1195 331Z"
        fill="#2b7f99"
      />
      <path
        d="M1080 415L1165 389 1241 391 1262 355 1359 333 1431 263 1518 257 1600 220V490H1097L1237 461 1300 454Z"
        fill="#11396b"
      />
      <path
        d="M1600 294L1526 313 1411 416 1343 432 1301 472 1123 490 920 560 600 620 0 760V840H1600Z"
        fill="#071f48"
      />
    </g>
    <g className="harbor-pines">
      <path
        d="M0 312L57 334 126 391 205 413 267 470 389 490 710 552 1200 638 1600 690V840H0Z"
        fill="#071f48"
      />
      {Array.from({ length: 13 }, (_, i) => (
        <use
          fill="#071f48"
          href="#vn-fir"
          key={i}
          transform={`translate(${i * 15} ${232 + i * 9 - ((i * 11) % 45)}) scale(${2.5 - i * 0.1})`}
        />
      ))}
    </g>
    <path d="M978 333L952 373H978ZM981 319V373H1013Z" fill="#fff" />
    <path d="M947 376H1015L1002 383H957Z" fill="#154578" />
  </svg>
)

export const Coast = () => {
  const t = useTranslations('site.home.hero')
  const [out, sail] = useState(false)
  return (
    <div className="vn-coastline">
      <Ocean />
      <div className="vn-skipper" data-away={out}>
        <HomePet
          className="vn-boat-kiti"
          label={out ? t('back') : t('sail')}
          onPress={() => sail(!out)}
          state={out ? 'celebrate' : 'hello'}
        />
        <svg aria-hidden viewBox="0 0 164 38">
          <path d="M1 0H163L139 29H28Z" fill="#fb673c" />
          <path d="M15 15H151L139 29H28Z" fill="#152e51" />
          <path d="M10 31H152" stroke="white" strokeWidth="4" />
        </svg>
      </div>
    </div>
  )
}
