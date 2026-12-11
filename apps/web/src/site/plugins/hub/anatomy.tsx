import { cn } from 'cn'
import { FileCode, Folder, Sliders, Sparkles } from 'lucide-react'
import { useState } from 'react'

import type { CaptureRect } from '@/site/marketing/fragment'

import { ContentEnginePlayground } from '@/site/marketing/content-engine-playground'
import { Fragment } from '@/site/marketing/fragment'
import { WindowDots } from '@/site/marketing/screen-frame'
import { Eyebrow, MarketingSection } from '@/site/marketing/shared'

import type { AnatomyPart } from './content'

import { segmentClass } from './commands'
import { ANATOMY, ANATOMY_PARTS, ANATOMY_TREE } from './content'
import { HubWindow } from './hub-window'

const TREE_ROW =
  'flex h-7 w-full items-center gap-2 rounded-md pe-2 font-mono text-xs whitespace-nowrap'

/** The plugin's folder as a list; the files a part points at open that part. */
const FileTree = ({
  active,
  onPick,
}: {
  active: string
  onPick: (path: string) => void
}) => (
  <div className="flex min-w-0 flex-col gap-2">
    <p className="text-muted-foreground flex items-center gap-2 px-2 font-mono text-xs">
      <Folder aria-hidden className="size-3.5 shrink-0" />
      plugins/blog/src
    </p>
    <ul className="flex flex-col">
      {ANATOMY_TREE.map(({ depth, file, isFolder, name }) => {
        const Icon = isFolder ? Folder : FileCode
        const indent = depth === 1 ? 'ps-7' : 'ps-2'
        const label = (
          <>
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{isFolder ? `${name}/` : name}</span>
          </>
        )

        return (
          <li key={`${depth}-${name}`}>
            {file ? (
              <button
                aria-label={`Open ${file}`}
                aria-pressed={file === active}
                className={cn(
                  TREE_ROW,
                  indent,
                  'mk-hub-tab cursor-pointer touch-manipulation text-start',
                  file === active
                    ? 'bg-primary/15 text-foreground'
                    : 'text-foreground/80 hover:bg-muted hover:text-foreground',
                )}
                onClick={() => {
                  onPick(file)
                }}
                type="button"
              >
                {label}
              </button>
            ) : (
              <span
                className={cn(
                  TREE_ROW,
                  indent,
                  'text-muted-foreground',
                  isFolder && 'opacity-70',
                )}
              >
                {label}
              </span>
            )}
          </li>
        )
      })}
      <li className={cn(TREE_ROW, 'text-muted-foreground ps-2 opacity-70')}>
        … and a few more
      </li>
    </ul>
  </div>
)

const TOKEN =
  /(\/\/[^\n]*|"[^"\n]*"|\b(?:const|export|import|from|satisfies)\b)/

const tokenTone = (token: string) => {
  if (token.startsWith('//')) return 'text-muted-foreground'

  return token.startsWith('"') ? 'text-foreground' : 'text-primary'
}

/**
 * Colours a snippet with three tones: comments, strings and keywords. A split
 * on a pattern with one group puts the matches at the odd places.
 */
const paint = (code: string) =>
  code.split(TOKEN).map((piece, index) => {
    const key = `${index}-${piece.length}`

    return index % 2 === 1 ? (
      <span className={tokenTone(piece)} key={key}>
        {piece}
      </span>
    ) : (
      piece
    )
  })

/** One of the parts' layers in a shared grid cell: only the active one is seen. */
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

/** Every part's excerpt under one editor tab; the tallest sets the height. */
const CodePanel = ({ active }: { active: AnatomyPart }) => (
  <figure className="mk-hub-card bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl">
    <figcaption className="text-muted-foreground bg-muted/60 flex h-10 shrink-0 items-center gap-3 border-b px-4 font-mono text-xs">
      <WindowDots />
      <span className="truncate">plugins/blog/src/{active.path}</span>
    </figcaption>
    <div className="grid">
      {ANATOMY_PARTS.map((part) => (
        <Layer isActive={part.path === active.path} key={part.path}>
          <pre
            aria-label={`Excerpt of ${part.path}`}
            className="text-foreground/70 overflow-x-auto p-4 font-mono text-xs leading-relaxed"
            // A long line scrolls sideways, so the keyboard has to reach it.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <code>{paint(part.code)}</code>
          </pre>
        </Layer>
      ))}
    </div>
    <div className="bg-primary/10 grid border-t px-4 py-3">
      {ANATOMY_PARTS.map((part) => (
        <Layer isActive={part.path === active.path} key={part.path}>
          <p className="flex items-start gap-2 text-sm leading-relaxed">
            <Sparkles
              aria-hidden
              className="text-primary mt-1 size-4 shrink-0"
            />
            <span>
              <span className="font-medium">VitNode makes:</span>{' '}
              <span className="text-muted-foreground">{part.makes}</span>
            </span>
          </p>
        </Layer>
      ))}
    </div>
  </figure>
)

/** The width that fits a cut into the stage, which is 16 by 9 from `sm` up. */
const fitStyle = ({ h, w }: CaptureRect) =>
  ({
    '--mk-hub-fit': `${Math.min(100, Math.round(((w / h) * 9 * 100) / 16))}%`,
  }) as React.CSSProperties

/**
 * What the active part turns into: a whole component or a whole screen, all
 * in one cell. From `sm` up it is a 16:9 stage; on a phone every piece takes
 * the full width and the cell keeps the height of the tallest.
 */
const ResultStage = ({ active }: { active: AnatomyPart }) => (
  <div className="grid sm:aspect-video">
    {ANATOMY_PARTS.map((part) => (
      <Layer
        className="flex items-center justify-center"
        isActive={part.path === active.path}
        key={part.path}
      >
        {part.result.kind === 'cut' ? (
          <Fragment
            className="mk-hub-fit"
            cut={part.result.cut}
            depth={3}
            style={fitStyle(part.result.cut.rect)}
          />
        ) : (
          <HubWindow
            active={part.result.screen}
            className="w-full sm:w-4/5"
            screens={[part.result.screen]}
          />
        )}
      </Layer>
    ))}
  </div>
)

/**
 * "Anatomy of a plugin", the page's one technical section: the blog's folder,
 * a real excerpt of the picked file and what VitNode makes from it, beside the
 * six parts. The folder and the parts both pick the file.
 */
export const HubAnatomy = () => {
  const [mode, setMode] = useState<'files' | 'playground'>('playground')
  const [path, setPath] = useState(ANATOMY_PARTS[0]?.path ?? '')
  const active =
    ANATOMY_PARTS.find((part) => part.path === path) ?? ANATOMY_PARTS[0]

  if (!active) return null

  return (
    <div className="dark bg-background text-foreground border-y">
      <MarketingSection
        className="lg:grid lg:grid-cols-12 lg:gap-x-12 lg:gap-y-10"
        id="anatomy"
        labelledBy="anatomy-title"
      >
        <div className="flex min-w-0 flex-col items-start gap-4 lg:col-span-7">
          <Eyebrow>{ANATOMY.eyebrow}</Eyebrow>
          <h2
            className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
            id="anatomy-title"
          >
            {ANATOMY.title}
          </h2>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-5 lg:self-end">
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {ANATOMY.lead}
          </p>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {ANATOMY.more}
          </p>
        </div>

        <div className="flex lg:col-span-12">
          <div
            aria-label="Anatomy view"
            className="bg-muted flex w-fit max-w-full flex-wrap gap-0.5 rounded-xl p-1"
            role="group"
          >
            <button
              aria-pressed={mode === 'playground'}
              className={segmentClass(mode === 'playground')}
              onClick={() => {
                setMode('playground')
              }}
              type="button"
            >
              <Sliders aria-hidden />
              Interactive Content Engine
            </button>
            <button
              aria-pressed={mode === 'files'}
              className={segmentClass(mode === 'files')}
              onClick={() => {
                setMode('files')
              }}
              type="button"
            >
              <Folder aria-hidden />
              Browse blog plugin files
            </button>
          </div>
        </div>

        {mode === 'playground' ? (
          <ContentEnginePlayground className="lg:col-span-12" />
        ) : (
          <>
            <div
              aria-label="Files of the blog plugin"
              className="grid min-w-0 gap-2 sm:grid-cols-2 lg:col-span-5 lg:col-start-8 lg:grid-cols-1"
              role="group"
            >
              {ANATOMY_PARTS.map(({ Icon, path: partPath, text, title }) => {
                const isActive = partPath === active.path

                return (
                  <button
                    aria-pressed={isActive}
                    className={cn(
                      'mk-hub-tab flex cursor-pointer touch-manipulation items-start gap-3 rounded-xl border p-3 text-start',
                      isActive
                        ? 'border-primary bg-primary/10'
                        : 'hover:bg-muted/60 border-transparent',
                    )}
                    key={partPath}
                    onClick={() => {
                      setPath(partPath)
                    }}
                    type="button"
                  >
                    <span
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-primary/15 text-primary',
                      )}
                    >
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold">{title}</span>
                        <code className="text-muted-foreground font-mono text-xs">
                          {partPath}
                        </code>
                      </span>
                      <span className="text-muted-foreground text-sm leading-relaxed text-pretty">
                        {text}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="mk-hub-poster lg:col-span-7 lg:col-start-1 lg:row-start-3">
              {/*
                The part buttons do the same job, so the folder stays off phones
                and touch screens, where its rows would be too small to tap.
              */}
              <div className="mk-hub-card bg-card hidden rounded-2xl p-3 sm:block pointer-coarse:hidden">
                <FileTree active={active.path} onPick={setPath} />
              </div>
              <div className="flex flex-col gap-6">
                <CodePanel active={active} />
                <ResultStage active={active} />
              </div>
            </div>
          </>
        )}
      </MarketingSection>
    </div>
  )
}
