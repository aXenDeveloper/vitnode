import { ChatIcon } from '@vitnode/core/icons/chat'
import { ChatsIcon } from '@vitnode/core/icons/chats'
import { MagnifyingGlassIcon } from '@vitnode/core/icons/magnifying-glass'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { Bar } from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const DURATIONS = [900, 320, 320, 420, 3400] as const

const RESULTS = ['recap', 'library', 'photos'] as const

const Title = ({ query, title }: { query: string; title: string }) => {
  const start = query ? title.toLowerCase().indexOf(query.toLowerCase()) : -1

  if (start === -1) return <span className="truncate font-medium">{title}</span>

  return (
    <span className="truncate font-medium">
      {title.slice(0, start)}
      <span className="rounded-sm bg-orange-200 transition-colors duration-200 dark:bg-orange-400/30 motion-reduce:transition-none">
        {title.slice(start, start + query.length)}
      </span>
      {title.slice(start + query.length)}
    </span>
  )
}

/** The header search palette: auto-types while idle, and lets visitors type live on focus. */
export const SearchDialogScene = () => {
  const t = useTranslations('site.home.bento.search')
  const [typed, setTyped] = useState<null | string>(null)
  const { ref, step } = useLoopStep(DURATIONS, typed !== null)
  const query = typed ?? t('sample').slice(0, step)
  const results = RESULTS.filter((key) =>
    t(`results.${key}.title`)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )

  return (
    <div className="text-sm" ref={ref}>
      <span className="bg-background dark:bg-muted flex flex-col rounded-xl border p-1 shadow-lg">
        <span className="bg-card dark:bg-background flex flex-col overflow-hidden rounded-lg border">
          <label className="flex h-13 shrink-0 items-center gap-3 px-4">
            <MagnifyingGlassIcon
              aria-hidden
              className="text-muted-foreground size-5 shrink-0"
            />
            <span className="sr-only">{t('placeholder')}</span>
            <input
              className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none sm:text-lg"
              onChange={(event) => {
                setTyped(event.target.value)
              }}
              onFocus={() => {
                if (typed === null) setTyped('')
              }}
              placeholder={t('placeholder')}
              type="search"
              value={query}
            />
          </label>

          <span className="flex h-60 shrink-0 flex-col overflow-hidden border-t p-2">
            <span className="text-muted-foreground flex h-7 shrink-0 items-center px-2 text-xs font-medium">
              {t('group')}
            </span>
            {results.length === 0 && (
              <span className="text-muted-foreground px-2 py-4" role="status">
                {t('empty')}
              </span>
            )}
            {results.map((key) => {
              const title = t(`results.${key}.title`)
              const active = key === 'recap'
              const Icon = active ? ChatsIcon : ChatIcon

              return (
                <span className="vn-in shrink-0" key={key}>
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
                          <Title query={query.trim()} title={title} />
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
          </span>
        </span>
      </span>
    </div>
  )
}
