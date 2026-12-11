import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { Button, buttonVariants } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'
import { cn } from 'cn'
import {
  AppWindow,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  Eye,
  FolderPlus,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { PluginEntry } from '@/site/plugins/catalog'

import {
  CREATE_APP_COMMANDS,
  InstallCommand,
} from '@/site/marketing/install-command'
import { SITE_ORIGIN } from '@/site/marketing/links'
import {
  BUTTON,
  GitHubIcon,
  MarketingSection,
  SectionHeading,
  TextLink,
} from '@/site/marketing/shared'
import {
  PACKAGE_MANAGERS,
  usePackageManager,
} from '@/site/marketing/use-package-manager'

import type { PackageManager, PluginPageContent } from './types'

import { Layer, Marked, Segmented, Stack } from './parts'
import { KnockOnButtons } from './pets/knock'
import { ReactorPet } from './pets/reactor'

type Path = 'existing' | 'new'
type Way = 'agent' | PackageManager

const APP_NAME = 'my-community'

const ADD: Record<PackageManager, string> = {
  bun: 'bun add',
  npm: 'npm install',
  pnpm: 'pnpm add',
}

const COPIED_MS = 1500

const LINK =
  'group text-foreground relative inline-flex h-9 w-fit items-center gap-1.5 text-sm font-medium underline-offset-4 before:absolute before:inset-x-0 before:-inset-y-1 hover:underline'

const STEP = 'text-muted-foreground text-sm font-medium'

/** What to ask an AI coding agent for, in the app it is open in. */
const agentPrompt = (path: Path, pkg: string, guide: string) => {
  const steps = `register it in both config files, run the migrations and check the setup with vitnode doctor. Steps: ${SITE_ORIGIN}/docs/${guide}.md`

  return path === 'existing'
    ? `Add ${pkg} to this VitNode app: ${steps}`
    : `Create a VitNode app called ${APP_NAME} with create-vitnode-app@canary and read its AGENTS.md. Then add ${pkg}: ${steps}`
}

/** The prompt on a card with a button that copies it. */
const PromptCard = ({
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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      return
    }

    setIsCopied(true)
    onCopy()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setIsCopied(false)
    }, COPIED_MS)
  }

  return (
    <Card className="gap-3 p-4" size="sm">
      <div className="flex items-center justify-between gap-3">
        <span className={cn(STEP, 'flex items-center gap-1.5')}>
          <Bot aria-hidden className="size-4" />
          For Claude Code, Cursor or Codex
        </span>
        <Button
          className="pointer-coarse:h-11"
          onClick={() => void copy()}
          size="sm"
          variant="outline"
        >
          {/* Both labels share a cell, so the button keeps its width. */}
          <Stack as="span">
            <Layer
              as="span"
              className="flex items-center gap-1.5"
              shown={!isCopied}
            >
              <Copy aria-hidden />
              Copy prompt
            </Layer>
            <Layer
              as="span"
              className="flex items-center gap-1.5"
              shown={isCopied}
            >
              <Check aria-hidden className="text-primary" />
              Copied
            </Layer>
          </Stack>
        </Button>
      </div>
      <p className="text-sm leading-relaxed text-pretty wrap-break-word max-sm:line-clamp-5">
        {prompt}
      </p>
      <span aria-live="polite" className="sr-only">
        {isCopied ? 'Prompt copied' : ''}
      </span>
    </Card>
  )
}

/** One command with its copy button. */
const Command = ({
  command,
  onCopy,
}: {
  command: string
  onCopy: () => void
}) => (
  <InstallCommand
    className="min-h-11 w-full [&_code]:wrap-break-word"
    command={command}
    copiedLabel="Command copied"
    copyLabel="Copy the command"
    isMultiline
    onCopy={onCopy}
  />
)

/**
 * How to add the plugin: with bun, pnpm or npm, or by asking an AI agent,
 * into the app you have or a new one. Every combination is laid on one
 * cell, so the box keeps one size whichever is picked and nothing under it
 * moves. The package manager is the one picked anywhere on the site.
 */
const AddCommand = ({
  add,
  guide,
  name,
  onCopy,
}: {
  add: PluginPageContent['add']
  guide: string
  name: string
  onCopy: () => void
}) => {
  const [manager, setManager] = usePackageManager()
  const [isAgent, setIsAgent] = useState(false)
  const [path, setPath] = useState<Path>('existing')
  const way: Way = isAgent ? 'agent' : manager

  return (
    <div className="flex w-full max-w-xl min-w-0 flex-col items-start gap-4">
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <Segmented<Way>
          label="Install with"
          onChange={(next) => {
            if (next === 'agent') {
              setIsAgent(true)

              return
            }

            setIsAgent(false)
            setManager(next)
          }}
          options={[
            ...PACKAGE_MANAGERS.map((value) => ({
              className: 'font-mono',
              label: value,
              value,
            })),
            { Icon: Bot, label: 'AI agent', value: 'agent' as const },
          ]}
          value={way}
        />
        <Segmented<Path>
          label="Install into"
          onChange={setPath}
          options={[
            { Icon: AppWindow, label: 'Existing app', value: 'existing' },
            { Icon: FolderPlus, label: 'New project', value: 'new' },
          ]}
          value={path}
        />
      </div>

      <Stack className="w-full">
        {PACKAGE_MANAGERS.map((value) => (
          <Layer
            className="flex flex-col gap-2.5"
            key={`existing-${value}`}
            shown={way === value && path === 'existing'}
          >
            <span className={STEP}>1. Install in your app’s folder</span>
            <Command command={`${ADD[value]} ${add.package}`} onCopy={onCopy} />
            <span className={cn(STEP, 'pt-1')}>
              2. Register in your two config files &amp; run migrations
            </span>
            <pre className="bg-card text-muted-foreground overflow-x-auto rounded-xl border px-4 py-3 font-mono text-xs leading-relaxed">
              <code>{add.configSnippet}</code>
            </pre>
          </Layer>
        ))}
        {PACKAGE_MANAGERS.map((value) => (
          <Layer
            className="flex flex-col gap-2"
            key={`new-${value}`}
            shown={way === value && path === 'new'}
          >
            <span className={STEP}>1. Create the app</span>
            <Command
              command={`${CREATE_APP_COMMANDS[value]} ${APP_NAME}`}
              onCopy={onCopy}
            />
            <span className={cn(STEP, 'pt-1')}>
              2. Add the {name} inside it
            </span>
            <Command command={`${ADD[value]} ${add.package}`} onCopy={onCopy} />
          </Layer>
        ))}
        {(['existing', 'new'] as const).map((value) => (
          <Layer
            key={`agent-${value}`}
            shown={way === 'agent' && path === value}
          >
            <PromptCard
              onCopy={onCopy}
              prompt={agentPrompt(value, add.package, guide)}
            />
          </Layer>
        ))}
      </Stack>
    </div>
  )
}

/** Questions a visitor has before installing, side by side. */
const BeforeYouInstall = ({
  faq,
}: {
  faq: PluginPageContent['add']['faq']
}) => (
  <div className="flex flex-col gap-6">
    <h3 className="text-2xl font-semibold tracking-tight" id="plugin-faq">
      Before you install
    </h3>
    <ul
      aria-labelledby="plugin-faq"
      className={cn(
        'grid gap-6',
        faq.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3',
      )}
    >
      {faq.map((item) => (
        <li className="flex flex-col gap-2 border-t pt-5" key={item.key}>
          <h4 className="leading-snug font-semibold text-balance">
            {item.question}
          </h4>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {item.answer}
          </p>
        </li>
      ))}
    </ul>
  </div>
)

/**
 * "Add it": the command or the AI agent's prompt, the guide and the proof
 * links on a tinted block, with Tabby beside them reacting to every copy,
 * then three questions before installing and the way to the other plugin.
 */
export const AddSection = ({
  content,
  plugin,
}: {
  content: PluginPageContent
  plugin: PluginEntry
}) => {
  const [copies, setCopies] = useState(0)
  const { add, other } = content
  const name = plugin.name.toLowerCase()

  return (
    <MarketingSection id="add" labelledBy="plugin-add">
      <div className="bg-primary/5 grid items-center gap-8 rounded-3xl p-4 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-12">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
          <SectionHeading
            eyebrow="Add it"
            id="plugin-add"
            title={<Marked mark={add.mark} title={add.title} />}
          >
            {add.text}
          </SectionHeading>
          <AddCommand
            add={add}
            guide={content.guide}
            name={name}
            onCopy={() => {
              setCopies((count) => count + 1)
            }}
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link
              className={cn(
                buttonVariants({ size: 'lg' }),
                BUTTON,
                'mk-press mk-step',
              )}
              params={{ _splat: content.guide }}
              to="/docs/$"
            >
              <BookOpen aria-hidden />
              Read the {name} guide
            </Link>
            <Link<RegisteredRouter, string, string>
              className={LINK}
              href={plugin.live}
            >
              <Eye aria-hidden className="size-4" />
              See it on this site
            </Link>
            <a
              className={LINK}
              href={content.source}
              rel="noopener noreferrer"
              target="_blank"
            >
              <GitHubIcon className="size-4" />
              Source on GitHub
              <ArrowUpRight
                aria-hidden
                className="size-3.5 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </a>
          </div>
        </div>

        <div className="flex flex-col items-center gap-4 lg:col-span-5">
          {add.pet.kind === 'knock' ? (
            <KnockOnButtons copies={copies} cut={add.pet.perch} />
          ) : (
            <ReactorPet
              celebrateKey={copies}
              className="h-52 w-44 sm:h-60 sm:w-52"
            />
          )}
          <p className="text-muted-foreground max-w-xs text-center text-sm leading-relaxed text-pretty">
            {add.caption}
          </p>
        </div>
      </div>

      <BeforeYouInstall faq={add.faq} />

      <div className="bg-muted/60 flex flex-col gap-3 rounded-3xl p-6 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-8">
        <p className="max-w-xl leading-relaxed text-pretty">{other.line}</p>
        <TextLink
          className="shrink-0"
          params={{ slug: other.slug }}
          to="/plugins/$slug"
        >
          {other.link}
        </TextLink>
      </div>
    </MarketingSection>
  )
}
