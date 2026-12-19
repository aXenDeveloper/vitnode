import {
  ChatIcon,
  CheckCircleIcon,
  EyeIcon,
  MagnifyingGlassIcon,
} from '@phosphor-icons/react/ssr'
import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { Badge } from '@vitnode/core/components/ui/badge'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

const SAMPLE_TOPICS = [
  { id: 'stripe', points: 34, replies: 11 },
  { id: 'cold_brew', points: 18, replies: 9 },
  { id: 'sso', points: 27, replies: 6 },
  { id: 'moderators', points: 15, replies: 5 },
] as const

const PRESETS = ['stripe', 'sso', 'cold_brew'] as const

/**
 * Interactive "Similar topics while typing" demo for `/plugins/forum`, styled
 * in the `/plugins` (`ps-build`, `ps-sheet`, `ps-copy`, `ps-action`) system.
 */
export const ForumDuplicateDemo = () => {
  const t = useTranslations('site.plugins.page.similar')
  const [query, setQuery] = useState(() => t(`presets.${PRESETS[0]}`))
  const terms = query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter((word) => word.length >= 2)

  const matches =
    terms.length === 0
      ? []
      : SAMPLE_TOPICS.filter((topic) => {
          const haystack = (['title', 'forum', 'keywords'] as const)
            .map((field) => t(`topics.${topic.id}.${field}`))
            .join(' ')
            .toLowerCase()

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
          <h2 id="forum-similar-demo">{t('title')}</h2>
          <p>{t('lead')}</p>

          <div
            aria-label={t('presets_label')}
            className="flex flex-wrap gap-2"
            role="group"
          >
            {PRESETS.map((id) => {
              const preset = t(`presets.${id}`)

              return (
                <button
                  aria-pressed={query.toLowerCase() === preset}
                  className={cn(
                    'mk-press inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                    query.toLowerCase() === preset
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'bg-card text-muted-foreground hover:text-foreground',
                  )}
                  key={id}
                  onClick={() => {
                    setQuery(preset)
                  }}
                  type="button"
                >
                  <MagnifyingGlassIcon
                    aria-hidden
                    className="size-3.5"
                    weight="duotone"
                  />
                  {preset}
                </button>
              )
            })}
          </div>

          <Link<RegisteredRouter, string, string>
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              'ps-action bg-card w-fit',
            )}
            href="/forum"
          >
            <EyeIcon aria-hidden weight="duotone" />
            {t('visit')}
          </Link>
        </div>

        <div className="ps-sheet flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold" htmlFor="forum-demo-title">
              {t('field')}
            </label>
            <div className="relative flex items-center">
              <MagnifyingGlassIcon
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute start-3.5 size-4"
                weight="duotone"
              />
              <input
                className="bg-background focus-visible:ring-primary h-12 w-full rounded-xl border ps-10 pe-4 text-base outline-none focus-visible:ring-2"
                id="forum-demo-title"
                onChange={(event) => {
                  setQuery(event.target.value)
                }}
                placeholder={t('placeholder')}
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
                    {t('found_title')}
                  </span>
                  <Badge variant="success">
                    <CheckCircleIcon
                      aria-hidden
                      className="size-3"
                      weight="duotone"
                    />
                    {t('found')}
                  </Badge>
                </div>
                <ul className="flex flex-col gap-2">
                  {matches.slice(0, 3).map((topic) => (
                    <li
                      className="bg-muted/40 hover:bg-muted/70 flex flex-col gap-1.5 rounded-xl border p-3.5 transition-colors"
                      key={topic.id}
                    >
                      <p className="text-sm leading-snug font-semibold text-pretty">
                        {t(`topics.${topic.id}.title`)}
                      </p>
                      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <Badge variant="outline">
                          {t(`topics.${topic.id}.forum`)}
                        </Badge>
                        <span>{t(`topics.${topic.id}.solved`)}</span>
                        <span className="tabular-nums">
                          {t('points', { count: topic.points })}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <ChatIcon
                            aria-hidden
                            className="size-3"
                            weight="duotone"
                          />
                          {topic.replies}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="bg-muted/30 text-muted-foreground flex h-56 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-6 text-center text-sm">
                <p className="text-foreground font-medium">{t('empty')}</p>
                <p className="text-xs leading-relaxed">{t('empty_hint')}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
