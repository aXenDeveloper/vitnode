// The studio's preview: what an agent could build for each idea, drawn with
// the design system's own card, badge and button. Every idea has a public page
// and an admin view; all eight share one grid cell, so the window keeps the
// height of the tallest and nothing around it moves on a switch.
import {
  ActionSwapIcon,
  ActionSwapText,
} from '@vitnode/core/components/ui/action-swap'
import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import { BellIcon } from '@vitnode/core/icons/bell'
import { BellRingingIcon } from '@vitnode/core/icons/bell-ringing'
import { BookmarkIcon } from '@vitnode/core/icons/bookmark'
import { CalendarCheckIcon } from '@vitnode/core/icons/calendar-check'
import { CalendarPlusIcon } from '@vitnode/core/icons/calendar-plus'
import { CaretUpIcon } from '@vitnode/core/icons/caret-up'
import { ChatIcon } from '@vitnode/core/icons/chat'
import { CheckCircleIcon } from '@vitnode/core/icons/check-circle'
import { GlobeIcon } from '@vitnode/core/icons/globe'
import { MapPinIcon } from '@vitnode/core/icons/map-pin'
import { SquaresFourIcon } from '@vitnode/core/icons/squares-four'
import { ThumbsUpIcon } from '@vitnode/core/icons/thumbs-up'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import type { Translator } from '@/site/marketing/messages'

import type { Idea, IdeaKey } from './content'

import { CORE_ITEMS, GroupLabel, SidebarItem, WindowBar } from './admin-sidebar'
import { segmentClass } from './commands'
import { IDEAS } from './content'

export type PreviewView = 'admin' | 'public'

const Initials = ({ name }: { name: string }) => (
  <span
    aria-hidden
    className="bg-muted text-muted-foreground ring-card flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-2"
  >
    {name.slice(0, 1)}
  </span>
)

const PaneTitle = ({ children }: { children: React.ReactNode }) => (
  <p className="text-base font-semibold tracking-tight">{children}</p>
)

const VOTING_IDEAS = [
  { by: 'Marta', comments: 12, id: 'offline', status: 'planned', votes: 42 },
  { by: 'Jonas', comments: 7, id: 'emails', status: 'in_progress', votes: 31 },
  { by: 'Sofia', comments: 4, id: 'export', status: 'shipped', votes: 27 },
] as const

const STATUS_VARIANT = {
  in_progress: 'warning',
  planned: 'secondary',
  shipped: 'success',
} as const

interface SyncedStudioState {
  changelogFollowed: boolean
  changelogReacted: boolean
  eventGoing: boolean
  savedJobs: Partial<Record<string, boolean>>
  votedIdeas: Partial<Record<string, boolean>>
}

const VoteRow = ({
  hasVoted,
  idea,
  onToggle,
}: {
  hasVoted: boolean
  idea: (typeof VOTING_IDEAS)[number]
  onToggle: () => void
}) => {
  const t = useTranslations('site.plugins.hub.preview')

  return (
    <li className="flex items-center gap-3 rounded-xl border p-3">
      <button
        aria-label={t('voting.upvote', { title: t(`voting.items.${idea.id}`) })}
        aria-pressed={hasVoted}
        className={cn(
          'mk-press flex h-12 w-11 shrink-0 cursor-pointer touch-manipulation flex-col items-center justify-center rounded-lg border text-xs font-semibold tabular-nums transition-colors',
          hasVoted
            ? 'border-primary bg-primary/10 text-primary'
            : 'text-muted-foreground hover:text-foreground hover:bg-muted',
        )}
        onClick={onToggle}
        type="button"
      >
        <CaretUpIcon aria-hidden className="size-4" />
        {idea.votes + (hasVoted ? 1 : 0)}
      </button>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="truncate text-sm font-medium">
          {t(`voting.items.${idea.id}`)}
        </p>
        <p className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
          <Badge variant={STATUS_VARIANT[idea.status]}>
            {t(`voting.status.${idea.status}`)}
          </Badge>
          <span className="truncate">{idea.by}</span>
          <span className="flex items-center gap-1 tabular-nums">
            <ChatIcon aria-hidden className="size-3" />
            {idea.comments}
          </span>
        </p>
      </div>
    </li>
  )
}

/** A public page: its content on top and a note at the foot, so every page fills the window. */
const PAGE = 'flex flex-1 flex-col justify-between gap-3'

const VotingPage = ({
  onToggleVote,
  votedIdeas,
}: {
  onToggleVote: (id: string) => void
  votedIdeas: Partial<Record<string, boolean>>
}) => {
  const t = useTranslations('site.plugins.hub.preview')

  return (
    <div className={PAGE}>
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <PaneTitle>{t('voting.title')}</PaneTitle>
          <p className="text-muted-foreground text-xs">{t('voting.sort')}</p>
        </div>
        <ul className="flex flex-col gap-2">
          {VOTING_IDEAS.map((idea) => (
            <VoteRow
              hasVoted={votedIdeas[idea.id] === true}
              idea={idea}
              key={idea.id}
              onToggle={() => {
                onToggleVote(idea.id)
              }}
            />
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {t('voting.note')}
      </p>
    </div>
  )
}

const SEATS = 30
const TAKEN = 18

const EventsPage = ({
  isGoing,
  onToggleGoing,
}: {
  isGoing: boolean
  onToggleGoing: () => void
}) => {
  const t = useTranslations('site.plugins.hub.preview')
  const taken = TAKEN + (isGoing ? 1 : 0)

  return (
    <div className={PAGE}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 rounded-xl border p-3">
          <div className="flex items-start gap-3">
            <span className="bg-primary/10 text-primary flex size-12 shrink-0 flex-col items-center justify-center rounded-lg leading-none">
              <span className="text-xs font-semibold uppercase">
                {t('events.month')}
              </span>
              <span className="text-lg font-semibold tabular-nums">14</span>
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-semibold">{t('events.meetup')}</p>
              <p className="text-muted-foreground flex items-center gap-1 text-xs">
                <MapPinIcon aria-hidden className="size-3 shrink-0" />
                <span className="truncate">{t('events.place')}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
              <div
                className="bg-primary h-full origin-left rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{ transform: `scaleX(${taken / SEATS})` }}
              />
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">
              {t('events.seats', { seats: SEATS, taken })}
            </p>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div aria-hidden className="flex [&>*+*]:-ms-1.5">
              {['Ewa', 'Piotr', 'Nadia', 'Tom'].map((name) => (
                <Initials key={name} name={name} />
              ))}
            </div>
            <Button
              aria-pressed={isGoing}
              onClick={onToggleGoing}
              size="sm"
              variant={isGoing ? 'success' : 'default'}
            >
              <ActionSwapIcon value={isGoing ? 'in' : 'going'}>
                {isGoing ? (
                  <CalendarCheckIcon aria-hidden />
                ) : (
                  <CalendarPlusIcon aria-hidden />
                )}
              </ActionSwapIcon>
              <ActionSwapText value={isGoing ? 'in' : 'going'}>
                {t(isGoing ? 'events.in' : 'events.going')}
              </ActionSwapText>
            </Button>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {(['workshop', 'roasting'] as const).map((id) => (
            <li
              className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm"
              key={id}
            >
              <span className="truncate">{t(`events.${id}`)}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {t(`events.${id}_date`)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {t('events.note')}
      </p>
    </div>
  )
}

const JOBS = [
  { by: 'Ewa', id: 'trainer' },
  { by: 'Jonas', id: 'manager' },
  { by: 'Nadia', id: 'assistant' },
] as const

const JobRow = ({
  isSaved,
  job,
  onToggle,
}: {
  isSaved: boolean
  job: (typeof JOBS)[number]
  onToggle: () => void
}) => {
  const t = useTranslations('site.plugins.hub.preview')

  return (
    <li className="flex items-center gap-3 rounded-xl border p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-sm font-medium">
          {t(`jobs.items.${job.id}.title`)}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {t(`jobs.items.${job.id}.place`)} · {t('jobs.by', { name: job.by })}
        </p>
      </div>
      <Button
        aria-label={t('jobs.save', { title: t(`jobs.items.${job.id}.title`) })}
        aria-pressed={isSaved}
        className={cn(isSaved && 'text-primary')}
        onClick={onToggle}
        size="icon-sm"
        variant="ghost"
      >
        {isSaved ? (
          <CheckCircleIcon aria-hidden />
        ) : (
          <BookmarkIcon aria-hidden />
        )}
      </Button>
    </li>
  )
}

const JobsPage = ({
  onToggleSave,
  savedJobs,
}: {
  onToggleSave: (id: string) => void
  savedJobs: Partial<Record<string, boolean>>
}) => {
  const t = useTranslations('site.plugins.hub.preview')

  return (
    <div className={PAGE}>
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <PaneTitle>{t('jobs.title')}</PaneTitle>
          <Badge variant="success">{t('jobs.approved_by')}</Badge>
        </div>
        <ul className="flex flex-col gap-2">
          {JOBS.map((job) => (
            <JobRow
              isSaved={savedJobs[job.id] === true}
              job={job}
              key={job.id}
              onToggle={() => {
                onToggleSave(job.id)
              }}
            />
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {t('jobs.note')}
      </p>
    </div>
  )
}

const ChangelogPage = ({
  hasReacted,
  isFollowing,
  onToggleFollow,
  onToggleReact,
}: {
  hasReacted: boolean
  isFollowing: boolean
  onToggleFollow: () => void
  onToggleReact: () => void
}) => {
  const t = useTranslations('site.plugins.hub.preview')

  return (
    <div className={PAGE}>
      <div className="flex flex-col gap-3">
        <article className="flex flex-col gap-3 rounded-xl border p-3">
          <div className="flex items-center gap-2">
            <Badge>v2.4.0</Badge>
            <span className="text-muted-foreground text-xs">
              {t('changelog.date')}
            </span>
          </div>
          <p className="text-sm font-semibold">{t('changelog.title')}</p>
          <ul className="text-muted-foreground flex list-disc flex-col gap-1 ps-4 text-xs leading-relaxed">
            <li>{t('changelog.drafts')}</li>
            <li>{t('changelog.search')}</li>
          </ul>
          <div className="flex items-center gap-2">
            <Button
              aria-label={t('changelog.react')}
              aria-pressed={hasReacted}
              className={cn('tabular-nums', hasReacted && 'text-primary')}
              onClick={onToggleReact}
              size="sm"
              variant="outline"
            >
              <ThumbsUpIcon aria-hidden />
              {24 + (hasReacted ? 1 : 0)}
            </Button>
            <Button
              aria-pressed={isFollowing}
              onClick={onToggleFollow}
              size="sm"
              variant={isFollowing ? 'secondary' : 'outline'}
            >
              <ActionSwapIcon value={isFollowing ? 'following' : 'follow'}>
                {isFollowing ? (
                  <BellRingingIcon aria-hidden />
                ) : (
                  <BellIcon aria-hidden />
                )}
              </ActionSwapIcon>
              <ActionSwapText value={isFollowing ? 'following' : 'follow'}>
                {t(isFollowing ? 'changelog.following' : 'changelog.follow')}
              </ActionSwapText>
            </Button>
          </div>
        </article>
        <ul className="flex flex-col gap-2">
          {[
            { id: 'fixes', version: 'v2.3.1' },
            { id: 'polls', version: 'v2.3.0' },
          ].map(({ id, version }) => (
            <li
              className="flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm"
              key={version}
            >
              <Badge variant="outline">{version}</Badge>
              <span className="min-w-0 flex-1 truncate">
                {t(`changelog.${id}`)}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {t(`changelog.${id}_date`)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {t('changelog.note')}
      </p>
    </div>
  )
}

const adminRowsFor = (
  t: Translator,
  key: IdeaKey,
  synced: SyncedStudioState,
): readonly {
  status: string
  title: string
  variant: 'outline' | 'secondary' | 'success' | 'warning'
}[] => {
  switch (key) {
    case 'changelog':
      return [
        {
          status: `${24 + (synced.changelogReacted ? 1 : 0)} 👍 · ${t(synced.changelogFollowed ? 'changelog.following' : 'status.published')}`,
          title: 'v2.4.0',
          variant: 'success',
        },
        { status: t('status.draft'), title: 'v2.5.0', variant: 'secondary' },
        { status: t('status.published'), title: 'v2.3.1', variant: 'success' },
      ]
    case 'events':
      return [
        {
          status: `${TAKEN + (synced.eventGoing ? 1 : 0)} / ${SEATS}`,
          title: t('events.meetup'),
          variant: synced.eventGoing ? 'success' : 'outline',
        },
        { status: '9 / 12', title: t('events.workshop'), variant: 'outline' },
        { status: '4 / 20', title: t('events.roasting'), variant: 'outline' },
      ]
    case 'jobs': {
      const savedCount = Object.values(synced.savedJobs).filter(Boolean).length

      return [
        {
          status: t('status.waiting'),
          title: t('jobs.head_roaster'),
          variant: 'warning',
        },
        {
          status:
            savedCount > 0
              ? t('jobs.approved_saved', { count: savedCount })
              : t('status.approved'),
          title: t('jobs.items.trainer.title'),
          variant: 'success',
        },
        {
          status: t('status.approved'),
          title: t('jobs.items.manager.title'),
          variant: 'success',
        },
      ]
    }
    case 'voting':
      return VOTING_IDEAS.map((item) => ({
        status: `${item.votes + (synced.votedIdeas[item.id] ? 1 : 0)} · ${t(`voting.status.${item.status}`)}`,
        title: t(`voting.items.${item.id}`),
        variant: STATUS_VARIANT[item.status],
      }))
  }
}

const AdminView = ({
  idea,
  synced,
}: {
  idea: Idea
  synced: SyncedStudioState
}) => {
  const t = useTranslations('site.plugins.hub.preview')
  const tIdeas = useTranslations('site.plugins.hub.ideas')
  const tSidebar = useTranslations('site.plugins.hub.sidebar')
  const label = tIdeas(`${idea.key}.label`)
  const screen = tIdeas(`${idea.key}.admin1`)
  const rows = adminRowsFor(t, idea.key, synced)

  return (
    <div className="flex min-w-0 flex-1 gap-4">
      <nav
        aria-label={t('admin_label', { name: label })}
        className="flex w-full shrink-0 flex-col sm:w-52"
      >
        <GroupLabel>Core</GroupLabel>
        <ul className="flex flex-col gap-0.5">
          {CORE_ITEMS.slice(0, 5).map(({ Icon, key }) => (
            <SidebarItem Icon={Icon} key={key} label={tSidebar(key)} />
          ))}
        </ul>
        <GroupLabel className="mt-2">
          <span className="truncate">{label}</span>
          <Badge>{t('new')}</Badge>
        </GroupLabel>
        <ul className="flex flex-col gap-0.5">
          <SidebarItem Icon={idea.Icon} isActive label={screen} />
          <SidebarItem
            Icon={SquaresFourIcon}
            label={tIdeas(`${idea.key}.admin2`)}
          />
        </ul>
      </nav>
      <div className="hidden min-w-0 flex-1 flex-col gap-3 border-s ps-4 sm:flex">
        <div className="flex flex-col gap-1">
          <PaneTitle>{screen}</PaneTitle>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {t('staff_only')}
          </p>
        </div>
        <ul className="flex flex-col divide-y rounded-xl border">
          {rows.map(({ status, title, variant }) => (
            <li
              className="flex h-11 items-center justify-between gap-3 px-3 text-sm"
              key={title}
            >
              <span className="truncate">{title}</span>
              <Badge className="shrink-0 tabular-nums" variant={variant}>
                {status}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** The public page or the admin view of one idea, in the cell they all share. */
const Pane = ({
  children,
  isActive,
}: {
  children: React.ReactNode
  isActive: boolean
}) => (
  <div
    aria-hidden={!isActive}
    className="mk-hub-pane flex min-w-0 flex-col"
    data-active={isActive ? '' : undefined}
    inert={!isActive}
  >
    {children}
  </div>
)

/** The switch between the public page and the admin panel of the idea on view. */
export const ViewSwitch = ({
  onChange,
  view,
}: {
  onChange: (view: PreviewView) => void
  view: PreviewView
}) => {
  const t = useTranslations('site.plugins.hub.preview')

  return (
    <div
      aria-label={t('label')}
      className="bg-muted flex w-fit gap-0.5 rounded-xl p-1"
      role="group"
    >
      {(
        [
          { Icon: GlobeIcon, value: 'public' },
          { Icon: SquaresFourIcon, value: 'admin' },
        ] as const
      ).map(({ Icon, value }) => (
        <button
          aria-pressed={view === value}
          className={segmentClass(view === value)}
          key={value}
          onClick={() => {
            onChange(value)
          }}
          type="button"
        >
          <Icon aria-hidden />
          {t(`views.${value}`)}
        </button>
      ))}
    </div>
  )
}

/** The window with what the agent could build, for the idea and view on show. */
export const StudioPreview = ({
  idea,
  view,
}: {
  idea: Idea
  view: PreviewView
}) => {
  const [synced, setSynced] = useState<SyncedStudioState>({
    changelogFollowed: false,
    changelogReacted: false,
    eventGoing: false,
    savedJobs: {},
    votedIdeas: {},
  })

  const renderPublic = (key: IdeaKey) => {
    switch (key) {
      case 'changelog':
        return (
          <ChangelogPage
            hasReacted={synced.changelogReacted}
            isFollowing={synced.changelogFollowed}
            onToggleFollow={() => {
              setSynced((prev) => ({
                ...prev,
                changelogFollowed: !prev.changelogFollowed,
              }))
            }}
            onToggleReact={() => {
              setSynced((prev) => ({
                ...prev,
                changelogReacted: !prev.changelogReacted,
              }))
            }}
          />
        )
      case 'events':
        return (
          <EventsPage
            isGoing={synced.eventGoing}
            onToggleGoing={() => {
              setSynced((prev) => ({ ...prev, eventGoing: !prev.eventGoing }))
            }}
          />
        )
      case 'jobs':
        return (
          <JobsPage
            onToggleSave={(id) => {
              setSynced((prev) => ({
                ...prev,
                savedJobs: {
                  ...prev.savedJobs,
                  [id]: !prev.savedJobs[id],
                },
              }))
            }}
            savedJobs={synced.savedJobs}
          />
        )
      case 'voting':
        return (
          <VotingPage
            onToggleVote={(id) => {
              setSynced((prev) => ({
                ...prev,
                votedIdeas: {
                  ...prev.votedIdeas,
                  [id]: !prev.votedIdeas[id],
                },
              }))
            }}
            votedIdeas={synced.votedIdeas}
          />
        )
    }
  }

  return (
    <div className="mk-hub-card bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl">
      <WindowBar>
        yourcommunity.com
        {view === 'public' ? idea.path : `/admin/${idea.name}`}
      </WindowBar>
      <div className="grid p-4 sm:p-5">
        {IDEAS.map((entry) => [
          <Pane
            isActive={entry.key === idea.key && view === 'public'}
            key={`${entry.key}-public`}
          >
            {renderPublic(entry.key)}
          </Pane>,
          <Pane
            isActive={entry.key === idea.key && view === 'admin'}
            key={`${entry.key}-admin`}
          >
            <AdminView idea={entry} synced={synced} />
          </Pane>,
        ])}
      </div>
    </div>
  )
}
