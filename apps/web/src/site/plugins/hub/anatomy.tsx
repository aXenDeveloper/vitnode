import { cn } from 'cn'
import { FileCode, Folder } from 'lucide-react'

import { Fragment } from '@/site/marketing/fragment'
import { WindowDots } from '@/site/marketing/screen-frame'
import { Eyebrow, MarketingSection } from '@/site/marketing/shared'

import {
  ADMIN_NAV_CUT,
  ANATOMY,
  ANATOMY_FILE,
  ANATOMY_PARTS,
  ANATOMY_TREE,
} from './content'
import { IconTile } from './icon-tile'

const TREE_ROW =
  'flex h-7 w-full items-center gap-2 rounded-md pe-2 font-mono text-xs whitespace-nowrap'

/** The plugin's folder as a list, with the open file marked. */
const FileTree = () => (
  <div className="flex min-w-0 flex-col gap-2">
    <p className="text-muted-foreground flex items-center gap-2 px-2 font-mono text-xs">
      <Folder aria-hidden className="size-3.5 shrink-0" />
      plugins/blog/src
    </p>
    <ul className="flex flex-col">
      {ANATOMY_TREE.map(({ depth, isActive, isFolder, name }) => {
        const Icon = isFolder ? Folder : FileCode

        return (
          <li
            aria-current={isActive ? 'true' : undefined}
            className={cn(
              TREE_ROW,
              depth === 1 ? 'ps-7' : 'ps-2',
              isActive
                ? 'bg-primary/15 text-foreground'
                : 'text-muted-foreground',
              isFolder && 'opacity-70',
            )}
            key={`${depth}-${name}`}
          >
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{isFolder ? `${name}/` : name}</span>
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

/** A file's excerpt under a bar with its path, like an editor tab. */
const CodePanel = ({ code, path }: { code: string; path: string }) => (
  <figure className="mk-hub-card bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl">
    <figcaption className="text-muted-foreground bg-muted/60 flex h-10 shrink-0 items-center gap-3 border-b px-4 font-mono text-xs">
      <WindowDots />
      <span className="truncate">plugins/blog/src/{path}</span>
    </figcaption>
    <pre
      aria-label={`Excerpt of ${path}`}
      className="text-foreground/70 overflow-x-auto p-4 font-mono text-xs leading-relaxed"
      // A long line scrolls sideways, so the keyboard has to reach it.
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
    >
      <code>{paint(code)}</code>
    </pre>
  </figure>
)

/**
 * "Anatomy of a plugin", the page's one technical section: the blog's folder,
 * one real file from it and what that file turns into, beside six parts.
 */
export const HubAnatomy = () => (
  <div className="dark bg-background text-foreground border-y">
    <MarketingSection
      className="lg:grid lg:grid-cols-12 lg:items-center lg:gap-12"
      id="anatomy"
      labelledBy="anatomy-title"
    >
      <div className="flex min-w-0 flex-col gap-8 lg:col-span-6 lg:col-start-7 lg:row-start-1">
        <div className="flex flex-col items-start gap-4">
          <Eyebrow>{ANATOMY.eyebrow}</Eyebrow>
          <h2
            className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
            id="anatomy-title"
          >
            {ANATOMY.title}
          </h2>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {ANATOMY.lead}
          </p>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {ANATOMY.more}
          </p>
        </div>
        <ul className="grid gap-6 sm:grid-cols-2">
          {ANATOMY_PARTS.map(({ Icon, path, text, title }) => (
            <li className="flex items-start gap-4" key={path}>
              <IconTile Icon={Icon} tone="solid" />
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="font-semibold">{title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                  {text}
                </p>
                <code className="text-muted-foreground font-mono text-xs">
                  {path}
                </code>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="mk-hub-poster lg:col-span-6 lg:col-start-1 lg:row-start-1">
        <div className="mk-hub-card bg-card rounded-2xl p-3">
          <FileTree />
        </div>
        <div className="flex flex-col gap-4">
          <CodePanel code={ANATOMY_FILE.code} path={ANATOMY_FILE.path} />
          <Fragment className="w-3/5 self-end" cut={ADMIN_NAV_CUT} depth={3} />
        </div>
      </div>
    </MarketingSection>
  </div>
)
