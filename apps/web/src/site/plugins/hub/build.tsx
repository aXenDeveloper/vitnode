import { Button } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Hammer,
  Loader2,
  Play,
  Terminal,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ActionLink, Eyebrow, MarketingSection } from '@/site/marketing/shared'

import type { IdeaKey } from './content'
import type { PreviewView } from './studio-preview'

import { BoxPet } from './box-pet'
import { MakeCommand, ManagerSwitch, segmentClass } from './commands'
import { IDEAS, PILLARS, STUDIO } from './content'
import { useHub } from './hub-context'
import { IconTile } from './icon-tile'
import { StudioPreview, ViewSwitch } from './studio-preview'
import { useNear } from './use-near'

type Mode = 'cli' | 'prompt'

const COPIED_MS = 1500

/** One of several things that share a grid cell; only the active one is seen and reachable. */
const Layer = ({
  children,
  className,
  isActive,
}: {
  children: React.ReactNode
  className?: string
  isActive: boolean
}) => (
  <div
    aria-hidden={!isActive}
    className={cn('mk-hub-pane min-w-0', className)}
    data-active={isActive ? '' : undefined}
    inert={!isActive}
  >
    {children}
  </div>
)

/** The four ideas as a row of pills. */
const IdeaSwitch = ({
  active,
  onChange,
}: {
  active: IdeaKey
  onChange: (key: IdeaKey) => void
}) => (
  <div aria-label="Plugin idea" className="flex flex-wrap gap-2" role="group">
    {IDEAS.map(({ Icon, key, label }) => (
      <button
        aria-pressed={key === active}
        className={cn(
          'mk-hub-tab mk-press inline-flex h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap pointer-coarse:h-11',
          key === active
            ? 'border-primary bg-primary text-primary-foreground'
            : 'bg-card text-muted-foreground hover:text-foreground',
        )}
        key={key}
        onClick={() => {
          onChange(key)
        }}
        type="button"
      >
        <Icon aria-hidden className="size-4" />
        {label}
      </button>
    ))}
  </div>
)

/** Copies the prompt of the idea on view, then says so for a moment. */
const CopyPromptButton = ({
  onCopy,
  prompt,
}: {
  onCopy: () => void
  prompt: string
}) => {
  const [isCopied, setIsCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
    },
    [],
  )

  return (
    <>
      <Button
        className="h-11 w-full rounded-xl px-5 text-base sm:w-fit"
        onClick={() => {
          void navigator.clipboard.writeText(prompt).then(
            () => {
              setIsCopied(true)
              onCopy()
              window.clearTimeout(timer.current)
              timer.current = window.setTimeout(() => {
                setIsCopied(false)
              }, COPIED_MS)
            },
            () => undefined,
          )
        }}
        size="lg"
      >
        {isCopied ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span className="inline-grid">
          <span
            aria-hidden={isCopied}
            className={cn('col-start-1 row-start-1', isCopied && 'invisible')}
          >
            Copy prompt for your agent
          </span>
          <span
            aria-hidden={!isCopied}
            className={cn('col-start-1 row-start-1', !isCopied && 'invisible')}
          >
            Copied
          </span>
        </span>
      </Button>
      <span aria-live="polite" className="sr-only">
        {isCopied ? 'Prompt copied' : ''}
      </span>
    </>
  )
}

const sanitizeSlug = (raw: string) =>
  raw
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 28)

const buildStepsFor = (slug: string) =>
  [
    'Reading https://vitnode.com/llms-full.txt (400+ docs)',
    `Generating plugins/${slug}/src/content/entry.ts`,
    `Wiring /${slug} routes, AdminCP nav & staff permissions`,
    'vitnode doctor · 0 errors, 0 missing guards',
  ] as const

/** The prompt for the idea on view, or the generator command for developers who want the raw scaffold. */
const PromptCard = ({
  customName,
  ideaKey,
  onCopy,
  onCustomNameChange,
}: {
  customName: string
  ideaKey: IdeaKey
  onCopy: () => void
  onCustomNameChange: (value: string) => void
}) => {
  const [mode, setMode] = useState<Mode>('prompt')
  const idea = IDEAS.find(({ key }) => key === ideaKey) ?? IDEAS[0]

  if (!idea) return null

  const cleanSlug = sanitizeSlug(customName)
  const effectiveName = cleanSlug || idea.name
  const effectivePrompt = cleanSlug
    ? `Create a ${cleanSlug} plugin in this VitNode app with its own Content Engine type, public /${cleanSlug} pages, AdminCP management screens and role permissions. Use https://vitnode.com/llms-full.txt and finish with vitnode doctor.`
    : idea.prompt

  return (
    <div className="mk-hub-card bg-card flex min-w-0 flex-col gap-5 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          aria-label="How to start"
          className="bg-muted flex w-fit max-w-full gap-0.5 rounded-xl p-1"
          role="group"
        >
          {(
            [
              { Icon: Bot, label: 'Prompt', value: 'prompt' },
              { Icon: Terminal, label: 'Generator', value: 'cli' },
            ] as const
          ).map(({ Icon, label, value }) => (
            <button
              aria-pressed={mode === value}
              className={segmentClass(mode === value)}
              key={value}
              onClick={() => {
                setMode(value)
              }}
              type="button"
            >
              <Icon aria-hidden />
              {label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground sr-only">
            Custom plugin name
          </span>
          <input
            aria-label="Custom plugin name"
            className="bg-background focus-visible:ring-primary h-9 w-36 rounded-lg border px-2.5 font-mono text-xs outline-none focus-visible:ring-2"
            onChange={(event) => {
              onCustomNameChange(event.target.value)
            }}
            placeholder={`or try: recipes`}
            type="text"
            value={customName}
          />
        </label>
      </div>

      <div className="grid">
        <Layer className="flex flex-col gap-4" isActive={mode === 'prompt'}>
          <div className="bg-muted/60 rounded-xl p-4">
            <p className="font-mono text-sm leading-relaxed text-pretty">
              {effectivePrompt}
            </p>
          </div>
          <CopyPromptButton onCopy={onCopy} prompt={effectivePrompt} />
        </Layer>

        <Layer className="flex flex-col gap-4" isActive={mode === 'cli'}>
          <ManagerSwitch />
          <MakeCommand name={effectiveName} onCopy={onCopy} />
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {STUDIO.cliNote}
          </p>
        </Layer>
      </div>

      <div className="flex flex-col gap-3 border-t pt-4">
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {STUDIO.helper}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <ActionLink
            className="mk-press h-10 text-sm"
            params={{ _splat: 'guides/first-plugin' }}
            to="/docs/$"
            variant="outline"
          >
            <Hammer aria-hidden />
            Build your first plugin
          </ActionLink>
          <a
            className="text-primary relative inline-flex items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.5"
            href="/llms-full.txt"
          >
            <Bot aria-hidden className="size-4" />
            Docs for AI agents
          </a>
        </div>
      </div>
    </div>
  )
}

/**
 * "Build with AI agents": pick an idea or type your own plugin name, simulate
 * an agent session, copy the prompt, and interact with a live public/admin
 * preview whose state stays in sync.
 */
export const HubAgentStudio = () => {
  const { copies, onCopy } = useHub()
  const near = useNear<HTMLDivElement>(80)
  const [ideaKey, setIdeaKey] = useState<IdeaKey>('voting')
  const [customName, setCustomName] = useState('')
  const [view, setView] = useState<PreviewView>('public')
  const [simStep, setSimStep] = useState<number>(4)
  const simTimers = useRef<number[]>([])
  const idea = IDEAS.find(({ key }) => key === ideaKey) ?? IDEAS[0]

  useEffect(
    () => () => {
      for (const timer of simTimers.current) window.clearTimeout(timer)
    },
    [],
  )

  if (!idea) return null

  const cleanSlug = sanitizeSlug(customName)
  const steps = buildStepsFor(cleanSlug || idea.name)
  const isRunning = simStep < steps.length

  const runSimulation = () => {
    for (const timer of simTimers.current) window.clearTimeout(timer)
    simTimers.current = []

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setSimStep(steps.length)

      return
    }

    setSimStep(0)
    steps.forEach((_, index) => {
      const id = window.setTimeout(
        () => {
          setSimStep(index + 1)
        },
        (index + 1) * 550,
      )

      simTimers.current.push(id)
    })
  }

  return (
    <MarketingSection id="build" labelledBy="build-title">
      <div
        className="bg-primary/5 grid gap-8 rounded-3xl p-4 py-8 sm:p-10 lg:grid-cols-12 lg:p-12"
        ref={near.ref}
      >
        <div className="flex max-w-2xl min-w-0 flex-col items-start gap-4 lg:col-span-8 lg:row-start-1">
          <Eyebrow>{STUDIO.eyebrow}</Eyebrow>
          <h2
            className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
            id="build-title"
          >
            {STUDIO.title}
          </h2>
          <p className="text-muted-foreground text-lg leading-relaxed text-pretty">
            {STUDIO.lead}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 lg:col-span-12 lg:row-start-2">
          <IdeaSwitch
            active={ideaKey}
            onChange={(next) => {
              setIdeaKey(next)
              setCustomName('')
            }}
          />
          <Button
            disabled={isRunning}
            onClick={runSimulation}
            size="sm"
            variant="outline"
          >
            {isRunning ? (
              <Loader2 aria-hidden className="animate-spin" />
            ) : (
              <Play aria-hidden />
            )}
            {isRunning ? 'Agent building…' : 'Simulate agent build'}
          </Button>
        </div>

        <div className="min-w-0 lg:col-span-6 lg:row-start-3 xl:col-span-5">
          <PromptCard
            customName={customName}
            ideaKey={ideaKey}
            onCopy={onCopy}
            onCustomNameChange={setCustomName}
          />
        </div>

        <div className="flex min-w-0 items-center gap-4 sm:gap-6 lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:flex-col lg:justify-end lg:gap-3">
          <BoxPet
            burst={copies}
            className="w-28 shrink-0 sm:w-36 lg:w-44"
            isNear={near.isNear}
          />
          <p className="text-muted-foreground max-w-xs text-sm leading-relaxed text-pretty lg:text-center">
            {STUDIO.caption}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-3 lg:col-span-6 lg:row-start-3 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ViewSwitch onChange={setView} view={view} />
            <span className="text-muted-foreground font-mono text-xs">
              {isRunning
                ? `Step ${simStep + 1} / ${steps.length}`
                : 'vitnode doctor · 0 errors'}
            </span>
          </div>

          <ul
            aria-live="polite"
            className="bg-card grid gap-1.5 rounded-xl border p-3 font-mono text-xs"
          >
            {steps.map((line, index) => {
              const isDone = index < simStep
              const isCurrent = index === simStep

              return (
                <li
                  className={cn(
                    'flex items-center gap-2 transition-opacity duration-200',
                    isDone
                      ? 'text-foreground opacity-100'
                      : isCurrent
                        ? 'text-primary opacity-100'
                        : 'text-muted-foreground opacity-40',
                  )}
                  key={line}
                >
                  {isDone ? (
                    <CheckCircle2
                      aria-hidden
                      className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    />
                  ) : isCurrent ? (
                    <Loader2
                      aria-hidden
                      className="size-3.5 shrink-0 animate-spin"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="bg-muted-foreground/40 ms-1 me-0.5 size-2 shrink-0 rounded-full"
                    />
                  )}
                  <span className="truncate">{line}</span>
                </li>
              )
            })}
          </ul>

          <StudioPreview customName={cleanSlug} idea={idea} view={view} />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {STUDIO.sketch}
          </p>
        </div>

        <ul className="grid gap-6 border-t pt-8 sm:grid-cols-3 lg:col-span-12 lg:row-start-4">
          {PILLARS.map(({ Icon, text, title }) => (
            <li className="flex flex-col gap-3" key={title}>
              <IconTile Icon={Icon} />
              <h3 className="font-semibold">{title}</h3>
              <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                {text}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </MarketingSection>
  )
}
