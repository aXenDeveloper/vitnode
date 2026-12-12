import { cn } from 'cn'
import { Ellipsis, Languages } from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import {
  Bar,
  EASE,
  GUTTER,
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
    <div
      className={cn('absolute bottom-0 flex flex-col gap-3', GUTTER)}
      ref={ref}
    >
      <span
        aria-hidden
        className={cn('flex h-40 shrink-0 flex-col overflow-hidden', SURFACE)}
      >
        <span className={HEAD}>
          <span className="bg-foreground/10 size-6 shrink-0 rounded-full" />
          <Bar className="w-20" />
        </span>
        <span className="flex flex-1 flex-col justify-end gap-2.5 p-4">
          <Bar className="w-full" />
          <Bar className="w-4/5" />
          <Bar className="w-2/5" />
        </span>
      </span>

      <span className={cn('flex shrink-0 flex-col overflow-hidden', SURFACE)}>
        <span className={HEAD}>
          <SceneAvatar
            className="size-6 bg-rose-500 text-xs text-white"
            initial={t('author').charAt(0)}
          />
          <span className="text-sm font-semibold">{t('author')}</span>
          <span className="text-muted-foreground text-xs">{t('time')}</span>
          <Ellipsis
            aria-hidden
            className="text-muted-foreground ml-auto size-4 shrink-0"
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
            <Languages aria-hidden className="size-3.5 shrink-0" />
            <span className="grid min-w-0">
              <Variant className="truncate" shown={translated}>
                {t('notice')} ·{' '}
                <button
                  className="text-primary cursor-pointer font-medium underline-offset-4 hover:underline"
                  onClick={() => {
                    setPicked(0)
                  }}
                  type="button"
                >
                  {t('show_original')}
                </button>
              </Variant>
              <Variant className="truncate" shown={!translated}>
                {t('source')} ·{' '}
                <button
                  className="text-primary cursor-pointer font-medium underline-offset-4 hover:underline"
                  onClick={() => {
                    setPicked(1)
                  }}
                  type="button"
                >
                  {t('show_translation')}
                </button>
              </Variant>
            </span>
          </span>
        </span>
      </span>

      <div
        aria-label={t('title')}
        className="bg-foreground/5 dark:bg-foreground/10 w-full max-w-72 shrink-0 rounded-full p-1"
        role="group"
      >
        <div className="relative grid grid-cols-3">
          <span
            aria-hidden
            className={cn(
              'bg-card dark:bg-foreground/20 pointer-events-none absolute inset-y-0 left-0 w-1/3 rounded-full shadow-sm transition-transform duration-500 motion-reduce:transition-none',
              EASE,
            )}
            style={{ transform: `translateX(${step * 100}%)` }}
          />
          {LANGUAGES.map((language, index) => (
            <button
              aria-pressed={step === index}
              className={cn(
                'relative flex h-7 cursor-pointer touch-manipulation items-center justify-center rounded-full text-xs font-medium transition-colors duration-300 motion-reduce:transition-none',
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
