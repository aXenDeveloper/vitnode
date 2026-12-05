import { cn } from 'cn'
import {
  Baseline,
  Bold,
  ChevronDown,
  Italic,
  Link,
  List,
  ListOrdered,
  LoaderCircle,
  Pilcrow,
  Save,
} from 'lucide-react'
import { useTranslations } from 'use-intl'

import {
  entering,
  feedIds,
  GUTTER,
  pick,
  SceneAvatar,
  SURFACE,
  Variant,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const DURATIONS = [900, 900, 2400] as const
const LINES = 9
const WIDTHS = [92, 78, 100, 64, 86, 72, 96, 58] as const
const TYPED = [0.3, 0.65, 1] as const
const SELECTION = [
  'left-1/5 w-1/5',
  'left-1/5 w-2/5',
  'left-1/5 w-3/5',
] as const

const FLAG =
  'absolute bottom-full left-0 mb-0.5 flex h-4 items-center rounded-md rounded-bl-none px-1.5 text-xs leading-none font-semibold whitespace-nowrap'
const TOOL =
  'text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md'
const RULE = 'bg-border mx-1 h-5 w-px shrink-0'

const TOOLS = [
  {
    key: 'format',
    tools: [
      { Icon: Bold, key: 'bold' },
      { Icon: Italic, key: 'italic' },
      { Icon: Baseline, key: 'color' },
    ],
  },
  {
    key: 'lists',
    tools: [
      { Icon: List, key: 'bullets' },
      { Icon: ListOrdered, key: 'ordered' },
    ],
  },
] as const

export const EditorScene = () => {
  const t = useTranslations('site.home.bento.live')
  const { cycle, ref, step } = useLoopStep(DURATIONS)
  const reviewed = cycle - 3 - (Math.abs(cycle) % 2)
  const saved = step === DURATIONS.length - 1

  return (
    <div className={cn('absolute top-0', GUTTER)} ref={ref}>
      <span className={cn('flex h-80 flex-col overflow-hidden', SURFACE)}>
        <span className="flex h-11 shrink-0 items-center gap-2.5 border-b px-3">
          <span className="flex shrink-0">
            <SceneAvatar
              className="ring-card dark:ring-muted bg-primary text-primary-foreground size-6 text-xs ring-2"
              initial={t('first').charAt(0)}
            />
            <SceneAvatar
              className="ring-card dark:ring-muted -ml-1.5 size-6 bg-amber-400 text-xs text-amber-950 ring-2"
              initial={t('second').charAt(0)}
            />
          </span>
          <span className="text-muted-foreground grid min-w-0 flex-1 text-xs">
            <Variant className="flex items-center gap-1.5" shown={!saved}>
              <LoaderCircle
                aria-hidden
                className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              />
              {t('saving')}
            </Variant>
            <Variant
              className="flex min-w-0 items-center gap-1.5"
              shown={saved}
            >
              <span className="bg-warn size-2 shrink-0 rounded-full" />
              <span className="truncate">{t('saved')}</span>
            </Variant>
          </span>
          <span className="flex shrink-0 gap-px">
            <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-l-md">
              <Save aria-hidden className="size-3.5" />
            </span>
            <span className="bg-primary text-primary-foreground flex h-7 w-5 items-center justify-center rounded-r-md">
              <ChevronDown aria-hidden className="size-3" />
            </span>
          </span>
        </span>

        <span className="flex h-10 shrink-0 items-center border-b px-1.5">
          <span className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium">
            <Pilcrow aria-hidden className="text-muted-foreground size-3.5" />
            {t('block')}
            <ChevronDown aria-hidden className="text-muted-foreground size-3" />
          </span>
          {TOOLS.map(({ key, tools }) => (
            <span className="flex shrink-0 items-center" key={key}>
              <span className={RULE} />
              {tools.map(({ Icon, key: tool }) => (
                <span className={TOOL} key={tool}>
                  <Icon aria-hidden className="size-4" />
                </span>
              ))}
            </span>
          ))}
          <span className="hidden shrink-0 items-center @sm:flex">
            <span className={RULE} />
            <span className={TOOL}>
              <Link aria-hidden className="size-4" />
            </span>
          </span>
        </span>

        <span className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden px-4 pb-16">
          {feedIds(cycle, LINES, 'oldest').map((id) => {
            const typing = id === cycle
            const width = pick(WIDTHS, id) * (typing ? TYPED[step] : 1)

            return (
              <span
                className={cn(
                  'flex h-6 shrink-0 items-center',
                  entering(id, cycle),
                )}
                key={id}
              >
                <span
                  className="bg-foreground/10 relative block h-2 rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
                  style={{ width: `${width}%` }}
                >
                  <span
                    className={cn(
                      'absolute -inset-y-1 rounded-xs bg-amber-400/30 transition-[opacity,width] duration-700 ease-out motion-reduce:transition-none',
                      SELECTION[step],
                      id === reviewed ? 'opacity-100' : 'opacity-0',
                    )}
                  >
                    <span className="absolute inset-y-0 left-full w-0.5 bg-amber-500">
                      <span className={cn(FLAG, 'bg-amber-400 text-amber-950')}>
                        {t('second')}
                      </span>
                    </span>
                  </span>
                  {typing ? (
                    <span className="bg-primary absolute -inset-y-1 left-full ml-0.5 w-0.5">
                      <span
                        className={cn(
                          FLAG,
                          'bg-primary text-primary-foreground',
                        )}
                      >
                        {t('first')}
                      </span>
                    </span>
                  ) : null}
                </span>
              </span>
            )
          })}
        </span>
      </span>
    </div>
  )
}
