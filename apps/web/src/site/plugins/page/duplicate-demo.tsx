import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { Badge } from '@vitnode/core/components/ui/badge'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  CheckCircle2,
  Eye,
  MessageSquare,
  SearchCheck,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'

import { BlockEyebrow, Marked } from './parts'

interface SampleTopic {
  forum: string
  keywords: readonly string[]
  points: number
  replies: number
  solved: string
  title: string
}

const SAMPLE_TOPICS: readonly SampleTopic[] = [
  {
    forum: 'Billing & Stripe',
    keywords: ['stripe', 'webhook', 'role', 'vip', 'paid', 'checkout', 'cut'],
    points: 34,
    replies: 11,
    solved: 'Solved 2 weeks ago',
    title: 'Unlocking a VIP subforum automatically after Stripe Checkout',
  },
  {
    forum: 'Cold brew',
    keywords: ['cold', 'brew', 'ratio', 'grind', 'filter', 'iced', 'coffee'],
    points: 18,
    replies: 9,
    solved: 'Answered 3 weeks ago',
    title: 'Iced filter coffee vs cold brew: best grind size and ratio?',
  },
  {
    forum: 'SSO & Passkeys',
    keywords: ['sso', 'microsoft', 'slack', 'discord', 'passkey', 'login'],
    points: 27,
    replies: 6,
    solved: 'Solved last week',
    title: 'Enabling Microsoft, Slack and Discord SSO alongside Passkeys',
  },
  {
    forum: 'Moderation',
    keywords: ['role', 'roles', 'moderator', 'permission', 'approve', 'spam'],
    points: 15,
    replies: 5,
    solved: 'Answered 1 month ago',
    title: 'Scoping moderator permissions and warning points to one subforum',
  },
]

const PRESETS = ['stripe vip role', 'microsoft sso', 'cold brew ratio'] as const

/**
 * Interactive "Similar topics while typing" demo for `/plugins/forum`, styled
 * in the `/plugins` (`ps-build`, `ps-sheet`, `ps-copy`, `ps-action`) system.
 */
export const ForumDuplicateDemo = () => {
  const [query, setQuery] = useState<string>(PRESETS[0])
  const terms = query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter((word) => word.length >= 2)

  const matches =
    terms.length === 0
      ? []
      : SAMPLE_TOPICS.filter((topic) => {
          const haystack =
            `${topic.title} ${topic.forum} ${topic.keywords.join(' ')}`.toLowerCase()

          return terms.some((term) => haystack.includes(term))
        })

  return (
    <section
      aria-labelledby="forum-similar-demo"
      className="ps-build"
      id="try-similar"
    >
      <div className="ps-wrap ps-split">
        <div className="ps-copy">
          <BlockEyebrow Icon={SearchCheck}>Try similar topics</BlockEyebrow>
          <h2 id="forum-similar-demo">
            <Marked mark="Before you ask." title="Find an answer. {mark}" />
          </h2>
          <p>
            Start typing a topic or pick an example. Members see related
            discussions before they post the same question again.
          </p>

          <div
            aria-label="Sample member questions"
            className="flex flex-wrap gap-2"
            role="group"
          >
            {PRESETS.map((preset) => (
              <button
                aria-pressed={query.toLowerCase() === preset}
                className={cn(
                  'mk-press inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                  query.toLowerCase() === preset
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card text-muted-foreground hover:text-foreground',
                )}
                key={preset}
                onClick={() => {
                  setQuery(preset)
                }}
                type="button"
              >
                <Sparkles aria-hidden className="size-3.5" />
                {preset}
              </button>
            ))}
          </div>

          <Link<RegisteredRouter, string, string>
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              'ps-action bg-card w-fit',
            )}
            href="/forum"
          >
            <Eye aria-hidden />
            Visit the forum
          </Link>
        </div>

        <div className="ps-sheet flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold" htmlFor="forum-demo-title">
              New topic title
            </label>
            <div className="relative flex items-center">
              <SearchCheck
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute start-3.5 size-4"
              />
              <input
                className="bg-background focus-visible:ring-primary h-12 w-full rounded-xl border ps-10 pe-4 text-base outline-none focus-visible:ring-2"
                id="forum-demo-title"
                onChange={(event) => {
                  setQuery(event.target.value)
                }}
                placeholder="Type a question, e.g. stripe vip role…"
                type="text"
                value={query}
              />
            </div>
          </div>

          <div aria-live="polite" className="h-68 overflow-y-auto">
            {matches.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground text-xs font-medium">
                    Similar topics
                  </span>
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden className="size-3" />
                    Found a match
                  </Badge>
                </div>
                <ul className="flex flex-col gap-2">
                  {matches.slice(0, 3).map((topic) => (
                    <li
                      className="bg-muted/40 hover:bg-muted/70 flex flex-col gap-1.5 rounded-xl border p-3.5 transition-colors"
                      key={topic.title}
                    >
                      <p className="text-sm leading-snug font-semibold text-pretty">
                        {topic.title}
                      </p>
                      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <Badge variant="outline">{topic.forum}</Badge>
                        <span>{topic.solved}</span>
                        <span className="tabular-nums">
                          +{topic.points} points
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <MessageSquare aria-hidden className="size-3" />
                          {topic.replies}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="bg-muted/30 text-muted-foreground flex h-56 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-6 text-center text-sm">
                <p className="text-foreground font-medium">
                  No matches yet. Start a new discussion.
                </p>
                <p className="text-xs leading-relaxed">
                  Try &ldquo;stripe&rdquo;, &ldquo;microsoft&rdquo;,
                  &ldquo;roles&rdquo; or &ldquo;cold brew&rdquo;.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
