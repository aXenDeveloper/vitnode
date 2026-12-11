import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { Badge } from '@vitnode/core/components/ui/badge'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  MessageSquare,
  SearchCheck,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'

import {
  BUTTON,
  MarketingSection,
  SectionHeading,
} from '@/site/marketing/shared'

import { Marked } from './parts'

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
    forum: 'Cold brew',
    keywords: ['cold', 'brew', 'ratio', 'grind', 'filter', 'iced', 'coffee'],
    points: 18,
    replies: 9,
    solved: 'Answered 3 weeks ago',
    title: 'Iced filter coffee vs cold brew — best grind size and ratio?',
  },
  {
    forum: 'Espresso',
    keywords: ['espresso', 'dial', 'grind', 'sour', 'shot', 'extraction'],
    points: 24,
    replies: 14,
    solved: 'Answered 2 months ago',
    title: 'Fixing sour espresso shots without choking the basket',
  },
  {
    forum: 'Home roasting',
    keywords: ['roast', 'beans', 'light', 'first', 'crack', 'temperature'],
    points: 31,
    replies: 7,
    solved: 'Answered last week',
    title:
      'Roast log #3 — hitting first crack cleanly on light Ethiopian beans',
  },
  {
    forum: 'Moderation',
    keywords: ['role', 'roles', 'moderator', 'permission', 'approve', 'spam'],
    points: 15,
    replies: 5,
    solved: 'Answered 1 month ago',
    title: 'How to scope moderator permissions to a single subforum',
  },
]

const PRESETS = ['cold brew ratio', 'sour espresso', 'moderator roles'] as const

/**
 * Interactive "Similar topics while typing" demo for `/plugins/forum`.
 * Visitors type a question or tap a preset and watch matching answered topics
 * surface immediately before a duplicate thread is ever created.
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
    <MarketingSection id="try-similar" labelledBy="forum-similar-demo">
      <div className="bg-muted/40 grid gap-8 rounded-3xl border p-6 sm:p-10 lg:grid-cols-12 lg:items-center lg:gap-12">
        <div className="flex flex-col gap-5 lg:col-span-5">
          <SectionHeading
            eyebrow="Try it right here"
            id="forum-similar-demo"
            title={
              <Marked
                mark="before they are posted."
                title="Stop duplicate questions {mark}"
              />
            }
          >
            As a member types a new topic title, VitNode searches existing
            threads in real time and surfaces answered matches right beneath the
            input.
          </SectionHeading>

          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                aria-pressed={query.toLowerCase() === preset}
                className={cn(
                  'mk-press inline-flex h-8 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors pointer-coarse:h-10',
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
                <Sparkles aria-hidden className="size-3" />
                {preset}
              </button>
            ))}
          </div>

          <Link<RegisteredRouter, string, string>
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              BUTTON,
              'bg-card w-fit',
            )}
            href="/forum"
          >
            <Eye aria-hidden />
            Try the real forum on this site
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>

        <div className="bg-card flex min-w-0 flex-col gap-4 rounded-2xl border p-5 shadow-md lg:col-span-7">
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
                className="bg-background focus-visible:ring-primary h-11 w-full rounded-xl border ps-10 pe-4 text-base outline-none focus-visible:ring-2 sm:text-sm"
                id="forum-demo-title"
                onChange={(event) => {
                  setQuery(event.target.value)
                }}
                placeholder="Type a question, e.g. cold brew ratio…"
                type="text"
                value={query}
              />
            </div>
          </div>

          <div className="min-h-48">
            {matches.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-xs font-medium">
                    Already answered in your community
                  </span>
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden className="size-3" />
                    Duplicate prevented
                  </Badge>
                </div>
                <ul className="flex flex-col gap-2">
                  {matches.map((topic) => (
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
              <div className="bg-muted/30 text-muted-foreground flex h-44 flex-col items-center justify-center gap-1 rounded-xl border border-dashed p-6 text-center text-sm">
                <p className="text-foreground font-medium">
                  No matching topics yet — looks like a brand-new question.
                </p>
                <p className="text-xs">
                  Try typing &ldquo;cold brew&rdquo;, &ldquo;espresso&rdquo; or
                  &ldquo;roles&rdquo; to see instant matches.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </MarketingSection>
  )
}
