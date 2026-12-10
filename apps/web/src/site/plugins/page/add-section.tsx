import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowUpRight, BookOpen, Eye, Info } from 'lucide-react'
import { useState } from 'react'

import type { PluginEntry } from '@/site/plugins/catalog'

import { InstallCommand } from '@/site/marketing/install-command'
import {
  BUTTON,
  GitHubIcon,
  MarketingSection,
  SectionHeading,
  TextLink,
} from '@/site/marketing/shared'

import type { PackageManager, PluginPageContent } from './types'

import { Marked } from './parts'
import { KnockOnButtons } from './pets/knock'
import { ReactorPet } from './pets/reactor'

const MANAGERS: readonly PackageManager[] = ['bun', 'pnpm', 'npm']

const LINK =
  'group text-foreground relative inline-flex h-9 w-fit items-center gap-1.5 text-sm font-medium underline-offset-4 before:absolute before:inset-x-0 before:-inset-y-1 hover:underline'

/**
 * The command that adds the plugin, for bun, pnpm or npm. The card keeps one
 * width and one height whichever is picked, so nothing moves on a switch.
 */
const AddCommand = ({
  add,
  onCopy,
}: {
  add: PluginPageContent['add']
  onCopy: () => void
}) => {
  const [manager, setManager] = useState<PackageManager>('bun')

  return (
    <div className="flex w-full max-w-md min-w-0 flex-col items-start gap-3">
      <div
        aria-label="Package manager"
        className="bg-muted flex gap-1 rounded-xl p-1"
        role="group"
      >
        {MANAGERS.map((name) => (
          <button
            aria-pressed={manager === name}
            className={cn(
              'mk-plugin-seg relative h-8 cursor-pointer rounded-lg px-3 font-mono text-sm before:absolute before:inset-x-0 before:-inset-y-2',
              manager === name
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
            key={name}
            onClick={() => {
              setManager(name)
            }}
            type="button"
          >
            {name}
          </button>
        ))}
      </div>
      <InstallCommand
        className="min-h-16 w-full sm:min-h-11"
        command={add.commands[manager]}
        copiedLabel="Command copied"
        copyLabel="Copy the command"
        isMultiline
        onCopy={onCopy}
      />
      {add.note ? (
        <p className="text-muted-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty">
          <Info aria-hidden className="text-warn mt-0.5 size-4 shrink-0" />
          {add.note}
        </p>
      ) : null}
    </div>
  )
}

/**
 * "Add it": the command, the guide and the proof links on a tinted block,
 * with Tabby beside them reacting to every copy, then the way to the other
 * plugin.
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

  return (
    <MarketingSection id="add" labelledBy="plugin-add">
      <div className="bg-primary/5 grid items-center gap-8 rounded-3xl p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-12">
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
              Read the {plugin.name.toLowerCase()} guide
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
          <p className="text-muted-foreground max-w-md text-sm leading-relaxed text-pretty">
            {add.move}
          </p>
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
