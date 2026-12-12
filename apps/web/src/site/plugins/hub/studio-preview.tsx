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
import { cn } from 'cn'
import {
  Bell,
  BellRing,
  Bookmark,
  BookmarkCheck,
  CalendarCheck,
  CalendarPlus,
  ChevronUp,
  Globe,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  ThumbsUp,
} from 'lucide-react'
import { useState } from 'react'

import type { Idea, IdeaKey } from './content'

import { CORE_ITEMS, GroupLabel, SidebarItem, WindowBar } from './admin-sidebar'
import { segmentClass } from './commands'
import { IDEAS } from './content'

export type PreviewView = 'admin' | 'public'

/** Two labels in one cell: the button keeps the width of the longer one. */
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

/* ------------------------------------------------------------ Public pages */

const VOTING_IDEAS = [
  {
    by: 'Marta',
    comments: 12,
    status: 'Planned',
    title: 'Offline mode for mobile',
    votes: 42,
  },
  {
    by: 'Jonas',
    comments: 7,
    status: 'In progress',
    title: 'Dark mode for emails',
    votes: 31,
  },
  {
    by: 'Sofia',
    comments: 4,
    status: 'Shipped',
    title: 'Export members to CSV',
    votes: 27,
  },
] as const

const statusVariant = (status: string) => {
  if (status === 'Shipped') return 'success'

  return status === 'In progress' ? 'warning' : 'secondary'
}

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
}) => (
  <li className="flex items-center gap-3 rounded-xl border p-3">
    <button
      aria-label={`Upvote ${idea.title}`}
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
      <ChevronUp aria-hidden className="size-4" />
      {idea.votes + (hasVoted ? 1 : 0)}
    </button>
    <div className="flex min-w-0 flex-col gap-1">
      <p className="truncate text-sm font-medium">{idea.title}</p>
      <p className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
        <Badge variant={statusVariant(idea.status)}>{idea.status}</Badge>
        <span className="truncate">{idea.by}</span>
        <span className="flex items-center gap-1 tabular-nums">
          <MessageSquare aria-hidden className="size-3" />
          {idea.comments}
        </span>
      </p>
    </div>
  </li>
)

/** A public page: its content on top and a note at the foot, so every page fills the window. */
const PAGE = 'flex flex-1 flex-col justify-between gap-3'

const VotingPage = ({
  onToggleVote,
  votedIdeas,
}: {
  onToggleVote: (title: string) => void
  votedIdeas: Partial<Record<string, boolean>>
}) => (
  <div className={PAGE}>
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <PaneTitle>Ideas</PaneTitle>
        <p className="text-muted-foreground text-xs">Most votes first</p>
      </div>
      <ul className="flex flex-col gap-2">
        {VOTING_IDEAS.map((idea) => (
          <VoteRow
            hasVoted={votedIdeas[idea.title] === true}
            idea={idea}
            key={idea.title}
            onToggle={() => {
              onToggleVote(idea.title)
            }}
          />
        ))}
      </ul>
    </div>
    <p className="text-muted-foreground text-xs leading-relaxed">
      Upvote an idea above, then switch to Admin panel to see the live vote
      count sync.
    </p>
  </div>
)

const SEATS = 30
const TAKEN = 18

const EventsPage = ({
  isGoing,
  onToggleGoing,
}: {
  isGoing: boolean
  onToggleGoing: () => void
}) => {
  const taken = TAKEN + (isGoing ? 1 : 0)

  return (
    <div className={PAGE}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 rounded-xl border p-3">
          <div className="flex items-start gap-3">
            <span className="bg-primary/10 text-primary flex size-12 shrink-0 flex-col items-center justify-center rounded-lg leading-none">
              <span className="text-xs font-semibold uppercase">May</span>
              <span className="text-lg font-semibold tabular-nums">14</span>
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-semibold">Spring meetup</p>
              <p className="text-muted-foreground flex items-center gap-1 text-xs">
                <MapPin aria-hidden className="size-3 shrink-0" />
                <span className="truncate">Café Główna, Kraków · 18:00</span>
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
              {taken} of {SEATS} seats taken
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
                  <CalendarCheck aria-hidden />
                ) : (
                  <CalendarPlus aria-hidden />
                )}
              </ActionSwapIcon>
              <ActionSwapText value={isGoing ? 'in' : 'going'}>
                {isGoing ? 'You’re in' : 'Going'}
              </ActionSwapText>
            </Button>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {[
            { date: 'Jun 2', title: 'Latte art workshop' },
            { date: 'Jun 19', title: 'Roasting night' },
          ].map(({ date, title }) => (
            <li
              className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm"
              key={title}
            >
              <span className="truncate">{title}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {date}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Click Going and flip to Admin panel — seats update live.
      </p>
    </div>
  )
}

const JOBS = [
  { by: 'Ewa', place: 'Kraków · Full time', title: 'Barista trainer' },
  { by: 'Jonas', place: 'Remote · Part time', title: 'Community manager' },
  { by: 'Nadia', place: 'Gdańsk · Full time', title: 'Roastery assistant' },
] as const

const JobRow = ({
  isSaved,
  job,
  onToggle,
}: {
  isSaved: boolean
  job: (typeof JOBS)[number]
  onToggle: () => void
}) => (
  <li className="flex items-center gap-3 rounded-xl border p-3">
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <p className="truncate text-sm font-medium">{job.title}</p>
      <p className="text-muted-foreground truncate text-xs">
        {job.place} · posted by {job.by}
      </p>
    </div>
    <Button
      aria-label={`Save ${job.title}`}
      aria-pressed={isSaved}
      className={cn(isSaved && 'text-primary')}
      onClick={onToggle}
      size="icon-sm"
      variant="ghost"
    >
      {isSaved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
    </Button>
  </li>
)

const JobsPage = ({
  onToggleSave,
  savedJobs,
}: {
  onToggleSave: (title: string) => void
  savedJobs: Partial<Record<string, boolean>>
}) => (
  <div className={PAGE}>
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <PaneTitle>Open roles</PaneTitle>
        <Badge variant="success">Approved by moderators</Badge>
      </div>
      <ul className="flex flex-col gap-2">
        {JOBS.map((job) => (
          <JobRow
            isSaved={savedJobs[job.title] === true}
            job={job}
            key={job.title}
            onToggle={() => {
              onToggleSave(job.title)
            }}
          />
        ))}
      </ul>
    </div>
    <p className="text-muted-foreground text-xs leading-relaxed">
      A new role waits in the admin panel until a moderator approves it.
    </p>
  </div>
)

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
}) => (
  <div className={PAGE}>
    <div className="flex flex-col gap-3">
      <article className="flex flex-col gap-3 rounded-xl border p-3">
        <div className="flex items-center gap-2">
          <Badge>v2.4.0</Badge>
          <span className="text-muted-foreground text-xs">May 12</span>
        </div>
        <p className="text-sm font-semibold">
          Offline drafts and faster search
        </p>
        <ul className="text-muted-foreground flex list-disc flex-col gap-1 ps-4 text-xs leading-relaxed">
          <li>Drafts save on your device when the connection drops.</li>
          <li>Search answers in half the time.</li>
        </ul>
        <div className="flex items-center gap-2">
          <Button
            aria-label="React with a thumbs up"
            aria-pressed={hasReacted}
            className={cn('tabular-nums', hasReacted && 'text-primary')}
            onClick={onToggleReact}
            size="sm"
            variant="outline"
          >
            <ThumbsUp aria-hidden />
            {24 + (hasReacted ? 1 : 0)}
          </Button>
          <Button
            aria-pressed={isFollowing}
            onClick={onToggleFollow}
            size="sm"
            variant={isFollowing ? 'secondary' : 'outline'}
          >
            <ActionSwapIcon value={isFollowing ? 'following' : 'follow'}>
              {isFollowing ? <BellRing aria-hidden /> : <Bell aria-hidden />}
            </ActionSwapIcon>
            <ActionSwapText value={isFollowing ? 'following' : 'follow'}>
              {isFollowing ? 'Following' : 'Follow'}
            </ActionSwapText>
          </Button>
        </div>
      </article>
      <ul className="flex flex-col gap-2">
        {[
          { date: 'Apr 28', title: 'Bug fixes', version: 'v2.3.1' },
          { date: 'Apr 9', title: 'Polls in topics', version: 'v2.3.0' },
        ].map(({ date, title, version }) => (
          <li
            className="flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm"
            key={version}
          >
            <Badge variant="outline">{version}</Badge>
            <span className="min-w-0 flex-1 truncate">{title}</span>
            <span className="text-muted-foreground shrink-0 text-xs">
              {date}
            </span>
          </li>
        ))}
      </ul>
    </div>
    <p className="text-muted-foreground text-xs leading-relaxed">
      Followers get a notification for each new release.
    </p>
  </div>
)

/* -------------------------------------------------------------- Admin view */

const adminRowsFor = (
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
          status: `${24 + (synced.changelogReacted ? 1 : 0)} 👍 · ${synced.changelogFollowed ? 'Following' : 'Published'}`,
          title: 'v2.4.0',
          variant: 'success',
        },
        { status: 'Draft', title: 'v2.5.0', variant: 'secondary' },
        { status: 'Published', title: 'v2.3.1', variant: 'success' },
      ]
    case 'events':
      return [
        {
          status: `${TAKEN + (synced.eventGoing ? 1 : 0)} / ${SEATS}`,
          title: 'Spring meetup',
          variant: synced.eventGoing ? 'success' : 'outline',
        },
        { status: '9 / 12', title: 'Latte art workshop', variant: 'outline' },
        { status: '4 / 20', title: 'Roasting night', variant: 'outline' },
      ]
    case 'jobs': {
      const savedCount = Object.values(synced.savedJobs).filter(Boolean).length

      return [
        { status: 'Waiting', title: 'Head roaster', variant: 'warning' },
        {
          status:
            savedCount > 0 ? `Approved · ${savedCount} saved` : 'Approved',
          title: 'Barista trainer',
          variant: 'success',
        },
        { status: 'Approved', title: 'Community manager', variant: 'success' },
      ]
    }
    case 'voting':
      return VOTING_IDEAS.map((item) => ({
        status: `${item.votes + (synced.votedIdeas[item.title] ? 1 : 0)} · ${item.status}`,
        title: item.title,
        variant: statusVariant(item.status),
      }))
  }
}

const AdminView = ({
  customLabel,
  idea,
  synced,
}: {
  customLabel?: string
  idea: Idea
  synced: SyncedStudioState
}) => {
  const rows = adminRowsFor(idea.key, synced)

  return (
    <div className="flex min-w-0 flex-1 gap-4">
      <nav
        aria-label={`Admin panel with the ${customLabel ?? idea.label} plugin, as an example`}
        className="flex w-full shrink-0 flex-col sm:w-52"
      >
        <GroupLabel>Core</GroupLabel>
        <ul className="flex flex-col gap-0.5">
          {CORE_ITEMS.slice(0, 5).map(({ Icon, label }) => (
            <SidebarItem Icon={Icon} key={label} label={label} />
          ))}
        </ul>
        <GroupLabel className="mt-2">
          <span className="truncate">{customLabel ?? idea.label}</span>
          <Badge>New</Badge>
        </GroupLabel>
        <ul className="flex flex-col gap-0.5">
          <SidebarItem Icon={idea.Icon} isActive label={idea.admin[0]} />
          <SidebarItem Icon={LayoutDashboard} label={idea.admin[1]} />
        </ul>
      </nav>
      <div className="hidden min-w-0 flex-1 flex-col gap-3 border-s ps-4 sm:flex">
        <div className="flex flex-col gap-1">
          <PaneTitle>{idea.admin[0]}</PaneTitle>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Staff see this screen only with the plugin’s permissions.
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

/* ------------------------------------------------------------------ Window */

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
}) => (
  <div
    aria-label="Preview"
    className="bg-muted flex w-fit gap-0.5 rounded-xl p-1"
    role="group"
  >
    {(
      [
        { Icon: Globe, label: 'Public page', value: 'public' },
        { Icon: LayoutDashboard, label: 'Admin panel', value: 'admin' },
      ] as const
    ).map(({ Icon, label, value }) => (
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
        {label}
      </button>
    ))}
  </div>
)

/** The window with what the agent could build, for the idea and view on show. */
export const StudioPreview = ({
  customName,
  idea,
  view,
}: {
  customName?: string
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

  const slug = customName?.trim() ? customName.trim() : idea.name
  const publicPath = customName?.trim() ? `/${slug}` : idea.path
  const displayLabel = customName?.trim()
    ? slug
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    : idea.label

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
            onToggleSave={(title) => {
              setSynced((prev) => ({
                ...prev,
                savedJobs: {
                  ...prev.savedJobs,
                  [title]: !prev.savedJobs[title],
                },
              }))
            }}
            savedJobs={synced.savedJobs}
          />
        )
      case 'voting':
        return (
          <VotingPage
            onToggleVote={(title) => {
              setSynced((prev) => ({
                ...prev,
                votedIdeas: {
                  ...prev.votedIdeas,
                  [title]: !prev.votedIdeas[title],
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
        {view === 'public' ? publicPath : `/admin/${slug}`}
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
            <AdminView
              customLabel={entry.key === idea.key ? displayLabel : undefined}
              idea={entry}
              synced={synced}
            />
          </Pane>,
        ])}
      </div>
    </div>
  )
}
