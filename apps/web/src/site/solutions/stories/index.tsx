import { Rocket } from 'lucide-react'

import { MarketingPage } from '@/site/marketing/marketing-page'
import { ActionLink, TextLink } from '@/site/marketing/shared'

import { SOLUTION_ICONS } from '../data'
import { glideTo } from './glide'
import { Guide, Player } from './player'
import { tours } from './tours'

export const Stories = () => (
  <MarketingPage className="vs-page sx-page">
    <div className="vs-wrap">
      <header className="vs-heading sx-heading">
        <h1>
          What can a community <span>do for your team?</span>
        </h1>
        <p>See how teams use VitNode, nine seconds at a time.</p>
        <nav aria-label="Skip to a solution" className="sx-jump">
          {tours.map(({ slug, label }) => {
            const Icon = SOLUTION_ICONS[slug]
            return (
              <a
                href={`#${slug}`}
                key={slug}
                onClick={(event) => {
                  const section = document.getElementById(slug)
                  if (
                    !section ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey
                  )
                    return
                  event.preventDefault()
                  window.history.replaceState(
                    window.history.state,
                    '',
                    `#${slug}`,
                  )
                  glideTo(section)
                }}
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </a>
            )
          })}
        </nav>
      </header>
      {tours.map((tour) => (
        <section
          aria-labelledby={`${tour.slug}-title`}
          className="sx-story"
          id={tour.slug}
          key={tour.slug}
          tabIndex={-1}
        >
          <div className="sx-copy">
            <span className="text-primary font-medium">{tour.label}</span>
            <h2 id={`${tour.slug}-title`}>{tour.title}</h2>
            <p>{tour.body}</p>
            <Guide tour={tour} />
          </div>
          <Player tour={tour} />
        </section>
      ))}
      <section className="vs-start">
        <h2>Make it yours.</h2>
        <p>
          Start with member accounts, roles and notifications. Add the features
          your community needs.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-6">
          <ActionLink
            className="rounded-full"
            params={{ _splat: 'dev/setup' }}
            to="/docs/$"
          >
            <Rocket aria-hidden className="size-4" />
            Start building
          </ActionLink>
          <TextLink to="/plugins">Browse plugins</TextLink>
        </div>
      </section>
    </div>
  </MarketingPage>
)
