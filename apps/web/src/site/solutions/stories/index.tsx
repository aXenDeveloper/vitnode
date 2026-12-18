import { Link } from '@tanstack/react-router'
import { ArrowDownIcon } from '@vitnode/core/icons/arrow-down'
import { CaretRightIcon } from '@vitnode/core/icons/caret-right'
import { CrownIcon } from '@vitnode/core/icons/crown'
import { FlagIcon } from '@vitnode/core/icons/flag'
import { GameControllerIcon } from '@vitnode/core/icons/game-controller'
import { GitBranchIcon } from '@vitnode/core/icons/git-branch'
import { LifebuoyIcon } from '@vitnode/core/icons/lifebuoy'
import { NewspaperIcon } from '@vitnode/core/icons/newspaper'
import { RobotIcon } from '@vitnode/core/icons/robot'
import { RocketIcon } from '@vitnode/core/icons/rocket'
import { ShieldCheckIcon } from '@vitnode/core/icons/shield-check'
import { UsersIcon } from '@vitnode/core/icons/users'
import { useTranslations } from 'use-intl'

import { StoryHero } from '@/site/marketing/backdrop'

import { SOLUTION_SLUGS } from '../catalog'
import { Landscape } from '../story/landscape'
import { StoryPage } from '../story/page'
import { Guide, Player } from './player'
import { tours } from './tours'

const icons = {
  ai: RobotIcon,
  security: ShieldCheckIcon,
  moderation: FlagIcon,
  deployment: RocketIcon,
  members: UsersIcon,
  'gaming-guild': GameControllerIcon,
  'help-center': LifebuoyIcon,
  'membership-site': CrownIcon,
  'multilingual-magazine': NewspaperIcon,
  'open-source-hub': GitBranchIcon,
}

const groups = [
  {
    id: 'platform',
    slugs: SOLUTION_SLUGS.filter(
      (slug) => !tours.some((tour) => tour.slug === slug),
    ),
  },
  { id: 'use_cases', slugs: tours.map((tour) => tour.slug) },
]

/** The solutions overview. Its route wraps it in the messages of `SOLUTIONS_NAMESPACES`. */
export const Stories = () => {
  const t = useTranslations('site.solutions')
  return (
    <StoryPage id="overview">
      <div className="sp-opening">
        <StoryHero
          lead={t('overview.lead')}
          scene={<Landscape id="overview" />}
          title={[t('overview.title1'), t('overview.title2')]}
        >
          <a className="sp-button" href="#solutions">
            <ArrowDownIcon aria-hidden size={18} />
            {t('overview.explore')}
          </a>
        </StoryHero>
        <nav
          aria-label={t('overview.all')}
          className="sp-container sp-story-demo sx-jump"
          id="solutions"
        >
          {groups.map(({ id, slugs }) => (
            <div key={id}>
              <h2 className="text-muted-foreground px-3 pb-2 text-sm font-medium">
                {t(`overview.${id}`)}
              </h2>
              {slugs.map((slug) => {
                const Icon = icons[slug]
                return (
                  <Link key={slug} params={{ slug }} to="/solutions/$slug">
                    <Icon aria-hidden className="size-4" />
                    {t(`names.${slug}`)}
                    <CaretRightIcon
                      aria-hidden
                      className="text-muted-foreground ml-auto size-4"
                    />
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
      </div>
      <div className="sp-container sx-page">
        {tours.map((tour) => (
          <section
            aria-labelledby={`${tour.slug}-title`}
            className="sx-story"
            id={tour.slug}
            key={tour.slug}
            tabIndex={-1}
          >
            <div className="sx-copy">
              <span className="text-primary font-medium">
                {t(`tours.${tour.slug}.label`)}
              </span>
              <h2 id={`${tour.slug}-title`}>{t(`tours.${tour.slug}.title`)}</h2>
              <p>{t(`tours.${tour.slug}.body`)}</p>
              <Guide tour={tour} />
            </div>
            <Player tour={tour} />
          </section>
        ))}
      </div>
    </StoryPage>
  )
}
