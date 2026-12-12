import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  ArrowDown,
  Bell,
  Bot,
  CalendarDays,
  CreditCard,
  Languages,
  Puzzle,
  Vote,
} from 'lucide-react'

const Logo = () => (
  <img alt="" height="80" src="/logo_vitnode_icon.svg" width="80" />
)

const tiles = [
  ['translations', Languages, 'ps-azure'],
  ['polls', Vote, 'ps-amber'],
  ['alerts', Bell, 'ps-rose'],
  ['vitnode', Logo, 'ps-logo'],
  ['events', CalendarDays, 'ps-azure'],
  ['payments', CreditCard, 'ps-jade'],
  ['plugins', Puzzle, 'ps-amber'],
] as const

/** The top of /plugins: a dock of feature tiles over the headline and two calls to action. */
export const HubHero = () => (
  <section aria-label="Plugin introduction" className="ps-intro" id="hero">
    <div className="ps-wrap ps-center">
      <div aria-hidden className="ps-dock">
        {tiles.map(([name, Icon, tone], index) => (
          <span
            className={tone}
            key={name}
            style={{ animationDelay: `${Math.abs(3 - index) * 55}ms` }}
          >
            <Icon />
          </span>
        ))}
      </div>
      <div className="ps-copy">
        <h1>
          Add a feature. <span className="block">Keep your app.</span>
        </h1>
        <p>
          Give members what they ask for. Start with a ready-made plugin or
          build your own with an AI agent.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            className={cn(buttonVariants({ size: 'lg' }), 'ps-action')}
            href="#plugins"
          >
            <ArrowDown aria-hidden />
            Browse plugins
          </a>
          <a
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              'ps-action',
            )}
            href="#build"
          >
            <Bot aria-hidden />
            Build with AI
          </a>
        </div>
      </div>
    </div>
  </section>
)
