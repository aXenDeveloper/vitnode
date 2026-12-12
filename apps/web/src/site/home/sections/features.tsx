import type { PointerEvent } from 'react'

import { ArrowUpRight } from 'lucide-react'
import { useTranslations } from 'use-intl'

import { appPictures } from '@/site/home/sections/core-features'

const cards = [
  'notifications',
  'websocket',
  'cron',
  'moderation',
  'ai',
  'payments',
  'search',
  'passkeys',
  'email',
] as const

const light = (event: PointerEvent<HTMLElement>) => {
  if (event.pointerType !== 'mouse') return
  const card = event.currentTarget
  const rect = card.getBoundingClientRect()
  card.style.setProperty('--beam-x', `${event.clientX - rect.left}px`)
  card.style.setProperty('--beam-y', `${event.clientY - rect.top}px`)
}

export const Features = () => {
  const t = useTranslations('site.home.features')

  return (
    <section className="vn-section" id="features">
      <div className="vn-wrap">
        <div className="vn-copy">
          <span className="vn-kicker">{t('kicker')}</span>
          <h2>{t('title')}</h2>
        </div>
        <div className="vn-bento">
          {cards.map((id) => {
            const { tone, Picture, interactive } = appPictures[id]
            return (
              <article
                className={`vn-card vn-app-card ${tone}`}
                key={id}
                onPointerMove={light}
              >
                <h3>
                  <a
                    className="flex min-h-11 items-center justify-between gap-2 underline-offset-4 hover:underline"
                    href={`/docs/dev/${id}`}
                  >
                    {t(`cards.${id}.title`)}
                    <ArrowUpRight aria-hidden className="vn-arrow size-5" />
                  </a>
                </h3>
                <p>{t(`cards.${id}.body`)}</p>
                <div
                  aria-hidden={!interactive}
                  className="vn-figure relative mt-auto h-72 shrink-0 overflow-hidden"
                  inert={!interactive}
                >
                  <Picture />
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
