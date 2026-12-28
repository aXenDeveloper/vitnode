import {
  ChatsIcon,
  CompassIcon,
  NewspaperIcon,
} from '@phosphor-icons/react/ssr'
import { Pet } from '@vitnode/core/components/pet/pet'
import { HrefLink } from '@vitnode/core/tanstack/link'
import { cn } from 'cn'
import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'

const destinations = [
  {
    name: 'forum',
    Icon: ChatsIcon,
    position: 'top-[4%] left-[8%] sm:top-[9%] sm:left-[12%]',
  },
  {
    name: 'blog',
    Icon: NewspaperIcon,
    position: '-right-1 top-[30%] sm:top-[34%]',
  },
  {
    name: 'discover',
    Icon: CompassIcon,
    position: 'bottom-[3%] left-[5%] sm:bottom-[10%] sm:left-[10%]',
  },
] as const

const Kiti = () => {
  const t = useTranslations('site.demo')
  const [pets, setPets] = useState(0)
  useEffect(() => {
    if (!pets) return
    const timeout = window.setTimeout(() => setPets(0), 2300)
    return () => window.clearTimeout(timeout)
  }, [pets])
  return (
    <button
      type="button"
      title={t('pet')}
      aria-label={t('pet')}
      className="absolute top-[29%] left-[34%] w-[32%] cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-[translate,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:hover:-translate-y-1 motion-safe:active:scale-[.97]"
      onClick={() => setPets((n) => n + 1)}
    >
      <Pet key={pets} className="size-full" state={pets ? 'love' : 'idle'} />
    </button>
  )
}

const Galaxy = () => (
  <svg aria-hidden className="size-full" viewBox="0 0 540 474">
    <defs>
      <radialGradient id="galaxy">
        <stop stopColor="#5189fb" stopOpacity=".4" />
        <stop offset="1" stopColor="#4572e3" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="bubble" x2=".95" y2="1">
        <stop stopColor="#86caff" stopOpacity=".56" />
        <stop offset=".45" stopColor="#325597" stopOpacity=".15" />
        <stop offset="1" stopColor="#6699ff" stopOpacity=".55" />
      </linearGradient>
      <linearGradient id="planet" x2="1" y2=".6">
        <stop stopColor="#ffe5a0" />
        <stop offset=".48" stopColor="#fe9c75" />
        <stop offset="1" stopColor="#a44257" />
      </linearGradient>
    </defs>
    <ellipse cx="270" cy="237" rx="270" ry="237" fill="url(#galaxy)" />
    {Array.from({ length: 84 }, (_, i) => (
      <circle
        key={i}
        cx={(i * 73 + 35) % 522}
        cy={(i * 173 + 42) % 462}
        r={i % 4 === 0 ? 2 : 1}
        fill="currentColor"
        opacity={i % 3 === 0 ? 0.55 : 0.2}
      />
    ))}
    <g fill="none" stroke="#719bf8">
      <circle cx="270" cy="237" r="189" strokeDasharray="3 7" opacity=".58" />
      <ellipse
        cx="270"
        cy="237"
        rx="257"
        ry="123"
        transform="rotate(-27 270 237)"
        opacity=".55"
      />
      <ellipse
        cx="270"
        cy="237"
        rx="253"
        ry="116"
        transform="rotate(32 270 237)"
        opacity=".4"
      />
      <circle cx="270" cy="237" r="121" fill="url(#bubble)" strokeWidth="2" />
      <path
        d="M170 203a108 108 0 0 1 77-69"
        stroke="#c6e7ff"
        strokeLinecap="round"
        strokeWidth="6"
      />
    </g>
    <g transform="translate(417 101) rotate(-23)">
      <circle r="30" fill="url(#planet)" />
      <path
        d="M-29-6C-91 15 91 15 29-6"
        fill="none"
        stroke="#ffd19e"
        strokeWidth="6"
      />
    </g>
    <circle cx="66" cy="192" r="12" fill="#6995e6" />
    <circle cx="372" cy="397" r="8" fill="#89dcf3" />
    <path
      d="M77 256l4 14 14 4-14 3-4 14-4-14-14-3 14-4Zm246-220 3 10 10 3-10 3-3 10-3-10-10-3 10-3Z"
      fill="#ffc681"
    />
  </svg>
)

export const Orbit = () => {
  const t = useTranslations('site.demo')
  const menu = useTranslations('site.menu')
  return (
    <nav
      aria-label={t('destinations')}
      className="relative row-start-1 mx-auto aspect-[1.14] w-full max-w-70 sm:max-w-94 lg:col-start-2 lg:max-w-145"
    >
      <Galaxy />
      <Kiti />
      {destinations.map(({ Icon, name, position }) => (
        <HrefLink
          key={name}
          href={'/' + name}
          className={cn(
            'bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground ease-fluid absolute flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium shadow-sm transition-colors motion-safe:transition-[background-color,color,translate] motion-safe:hover:-translate-y-0.5 sm:px-4',
            position,
          )}
        >
          <Icon aria-hidden weight="duotone" className="text-primary size-5" />
          {menu(name)}
        </HrefLink>
      ))}
    </nav>
  )
}
