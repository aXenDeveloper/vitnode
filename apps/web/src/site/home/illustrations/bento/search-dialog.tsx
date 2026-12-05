import { cn } from 'cn'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  MessageSquare,
  MessagesSquare,
  Search,
} from 'lucide-react'
import { useTranslations } from 'use-intl'

import { Bar, EASE, GUTTER, Kbd } from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const QUERIES = ['', 'm', 'me', 'mee', 'meet'] as const
const DURATIONS = [900, 320, 320, 420, 3400] as const

const RESULTS = ['recap', 'library', 'photos'] as const

const Title = ({ query, title }: { query: string; title: string }) => (
  <span className="truncate font-medium">
    <span
      className={cn(
        'rounded-sm transition-colors duration-200 motion-reduce:transition-none',
        query && 'bg-orange-200 dark:bg-orange-400/30',
      )}
    >
      {title.slice(0, query.length)}
    </span>
    {title.slice(query.length)}
  </span>
)

/** The header search palette: a grey frame around a white panel, as the app draws it. */
export const SearchDialogScene = () => {
  const t = useTranslations('site.home.bento.search')
  const { ref, step } = useLoopStep(DURATIONS)
  const query = QUERIES[step]
  const top = t('results.recap.title')

  return (
    <div className={cn('absolute top-0', GUTTER)} ref={ref}>
      <span className="bg-background dark:bg-muted flex flex-col rounded-xl border p-1 shadow-lg">
        <span className="bg-card dark:bg-background flex flex-col overflow-hidden rounded-lg border">
          <span className="flex h-13 shrink-0 items-center gap-3 px-4">
            <Search
              aria-hidden
              className="text-muted-foreground size-5 shrink-0"
            />
            <span className="flex min-w-0 flex-1 items-center text-lg">
              <span className="shrink-0">{query}</span>
              <span className="bg-primary h-5 w-0.5 shrink-0" />
              <span className="text-muted-foreground truncate">
                {query ? top.slice(query.length) : ` ${t('placeholder')}`}
              </span>
            </span>
            <span
              className={cn(
                'text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs transition-opacity duration-300 motion-reduce:transition-none',
                query ? 'opacity-100' : 'opacity-0',
              )}
            >
              <Kbd>Tab</Kbd>
              <span className="hidden @sm:block">{t('complete')}</span>
            </span>
          </span>

          <span className="flex h-52 shrink-0 flex-col overflow-hidden border-t p-2">
            <span className="text-muted-foreground flex h-7 shrink-0 items-center px-2 text-xs font-medium">
              {t('group')}
            </span>
            {RESULTS.map((key, index) => {
              const title = t(`results.${key}.title`)
              const matches = title.toLowerCase().startsWith(query)
              const active = index === 0
              const Icon = active ? MessagesSquare : MessageSquare

              return (
                <span
                  className={cn(
                    'grid shrink-0 transition-[grid-template-rows,opacity] duration-500 motion-reduce:transition-none',
                    EASE,
                    matches
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'grid-rows-[0fr] opacity-0',
                  )}
                  key={key}
                >
                  <span className="min-h-0 overflow-hidden">
                    <span
                      className={cn(
                        'flex items-start gap-3 rounded-lg p-2 text-sm',
                        active && 'bg-muted dark:bg-foreground/5',
                      )}
                    >
                      <span className="bg-muted dark:bg-foreground/5 text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md">
                        <Icon aria-hidden className="size-5" />
                      </span>
                      <span className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-2">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <Title query={query} title={title} />
                          {active ? (
                            <span className="text-muted-foreground hidden shrink-0 text-xs @sm:block">
                              {t('where')}
                            </span>
                          ) : null}
                          <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                            {t(`results.${key}.date`)}
                          </span>
                        </span>
                        {active ? (
                          <>
                            <Bar className="w-full" />
                            <Bar className="mb-1 w-3/5" />
                          </>
                        ) : null}
                      </span>
                    </span>
                  </span>
                </span>
              )
            })}
            <span
              className={cn(
                'text-primary flex h-9 shrink-0 items-center gap-2 px-2 text-sm font-medium transition-opacity duration-300 motion-reduce:transition-none',
                query ? 'opacity-100' : 'opacity-0',
              )}
            >
              <ArrowRight aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{t('all', { query })}</span>
            </span>
          </span>
        </span>

        <span className="text-muted-foreground flex h-9 shrink-0 items-center gap-1.5 px-3 text-xs">
          <Kbd>
            <ArrowUp aria-hidden className="size-3" />
          </Kbd>
          <Kbd>
            <ArrowDown aria-hidden className="size-3" />
          </Kbd>
          <span className="truncate">{t('navigate')}</span>
          <span className="ml-1.5 flex shrink-0">
            <Kbd>
              <CornerDownLeft aria-hidden className="size-3" />
            </Kbd>
          </span>
          <span className="hidden truncate @sm:block">{t('open')}</span>
          <span className="ml-auto flex shrink-0">
            <Kbd>Esc</Kbd>
          </span>
          <span className="shrink-0">{t('close')}</span>
        </span>
      </span>
    </div>
  )
}
