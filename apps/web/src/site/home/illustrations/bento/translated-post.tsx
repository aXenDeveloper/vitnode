import { DotsThreeOutlineIcon, TranslateIcon } from '@phosphor-icons/react/ssr'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import {
  EASE,
  SceneAvatar,
  SURFACE,
  Variant,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const DURATIONS = [2200, 2200, 3000] as const
const LANGUAGES = ['original', 'first', 'second'] as const

const HEAD =
  'bg-muted/60 dark:bg-foreground/5 flex h-11 shrink-0 items-center gap-2.5 border-b px-4'

export const TranslatedPostScene = () => {
  const t = useTranslations('site.home.bento.ai')
  const [picked, setPicked] = useState<null | number>(null)
  const { ref, step: loopStep } = useLoopStep(DURATIONS, picked !== null)
  const step = picked ?? loopStep
  const translated = step > 0

  return (
    <div className="grid gap-3" ref={ref}>
      <span className={cn('flex shrink-0 flex-col overflow-hidden', SURFACE)}>
        <span className={HEAD}>
          <SceneAvatar
            className="size-6 bg-rose-500 text-xs text-white"
            initial={t('author').charAt(0)}
          />
          <span className="text-sm font-semibold">{t('author')}</span>
          <span className="text-muted-foreground text-xs">{t('time')}</span>
          <DotsThreeOutlineIcon
            aria-hidden
            className="text-muted-foreground ml-auto size-4 shrink-0"
            weight="duotone"
          />
        </span>
        <span className="flex flex-col gap-3 p-4">
          <span className="grid leading-6 font-medium text-balance">
            {LANGUAGES.map((language, index) => (
              <Variant key={language} shown={step === index}>
                {t(`texts.${language}`)}
              </Variant>
            ))}
          </span>
          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
            <TranslateIcon
              aria-hidden
              className="size-3.5 shrink-0"
              weight="duotone"
            />
            {/* One button for both states, so a press never hides the focused one. */}
            <span className="grid min-w-0 leading-relaxed">
              <span className="col-start-1 row-start-1">
                {t(translated ? 'notice' : 'source')} ·{' '}
                <button
                  className="text-primary cursor-pointer font-medium underline-offset-4 hover:underline"
                  onClick={() => {
                    setPicked(translated ? 0 : 1)
                  }}
                  type="button"
                >
                  {t(translated ? 'show_original' : 'show_translation')}
                </button>
              </span>
              {/* The other state's line keeps the height; a button, so it is sized like one. */}
              <span aria-hidden className="invisible col-start-1 row-start-1">
                {t(translated ? 'source' : 'notice')} ·{' '}
                <button className="font-medium" tabIndex={-1} type="button">
                  {t(translated ? 'show_translation' : 'show_original')}
                </button>
              </span>
            </span>
          </span>
        </span>
      </span>

      <div
        aria-label={t('title')}
        className="bg-card/70 text-card-foreground mx-auto w-full max-w-72 shrink-0 rounded-full p-1"
        role="group"
      >
        <div className="relative grid grid-cols-3">
          <span
            aria-hidden
            className={cn(
              'bg-card dark:bg-foreground/20 pointer-events-none absolute inset-y-0 left-0 w-1/3 rounded-full shadow-sm transition-transform duration-200 motion-reduce:transition-none',
              EASE,
            )}
            style={{ transform: `translateX(${step * 100}%)` }}
          />
          {LANGUAGES.map((language, index) => (
            <button
              aria-pressed={step === index}
              className={cn(
                'relative flex h-11 cursor-pointer touch-manipulation items-center justify-center rounded-full text-sm font-medium transition-colors duration-150 motion-reduce:transition-none',
                step === index
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              key={language}
              onClick={() => {
                setPicked(index)
              }}
              type="button"
            >
              {t(`languages.${language}`)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
