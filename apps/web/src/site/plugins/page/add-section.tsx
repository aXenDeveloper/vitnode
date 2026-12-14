import { Link } from '@tanstack/react-router'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import {
  AppWindow,
  ArrowRight,
  BookOpen,
  Bot,
  ChevronDown,
  FolderPlus,
  Terminal,
} from 'lucide-react'
import { useState } from 'react'

import type { PluginEntry } from '@/site/plugins/catalog'

import {
  CREATE_APP_COMMANDS,
  InstallCommand,
} from '@/site/marketing/install-command'
import { SITE_ORIGIN } from '@/site/marketing/links'
import { GitHubIcon } from '@/site/marketing/shared'
import { usePackageManager } from '@/site/marketing/use-package-manager'

import type { PluginPageContent } from './types'

import { ManagerSwitch } from '../hub/commands'
import { addCommand } from '../hub/content'
import { MigrationSection } from './comparison-section'
import { BlockEyebrow, Layer, Marked, Segmented, Stack } from './parts'
import { KnockOnButtons } from './pets/knock'
import { ReactorPet } from './pets/reactor'

const paths = [
  { Icon: AppWindow, label: 'Existing app', value: 'existing' },
  { Icon: FolderPlus, label: 'New app', value: 'new' },
] as const

type Path = (typeof paths)[number]['value']

const runners = { bun: 'bunx', npm: 'npx', pnpm: 'pnpm exec' }

interface SetupProps {
  content: PluginPageContent
  plugin: PluginEntry
}

const ManualSteps = ({
  content,
  plugin,
  path,
  onCopy,
}: SetupProps & { onCopy: () => void; path: Path }) => {
  const [manager] = usePackageManager()
  const runner = runners[manager]
  const command = (value: string) => (
    <InstallCommand
      className="w-full"
      command={value}
      copiedLabel="Command copied"
      copyLabel={`Copy ${value}`}
      isMultiline
      key={value}
      onCopy={onCopy}
    />
  )

  return (
    <article className="ps-sheet flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-xl font-semibold text-balance">
          <Terminal aria-hidden /> Manual setup
        </h3>
        <ManagerSwitch />
      </div>
      <ol className="grid min-w-0 list-decimal leading-relaxed gap-4 ps-5 marker:text-muted-foreground">
        <li>
          <Stack>
            <Layer className="grid gap-2" shown={path === 'new'}>
              Create your app, then open its folder.
              {command(`${CREATE_APP_COMMANDS[manager]} my-community`)}
            </Layer>
            <Layer className="grid content-center" shown={path === 'existing'}>
              Open your VitNode project. Back up your database before changing
              it.
            </Layer>
          </Stack>
        </li>
        <li>
          <div className="grid gap-2">
            Install in the web app and any separate API app.
            {command(addCommand(manager, plugin.slug))}
          </div>
        </li>
        <li>
          <Link
            className="font-medium underline underline-offset-4"
            params={{ _splat: content.guide }}
            to="/docs/$"
          >
            Register the web and API plugins
          </Link>{' '}
          in their respective config files.
        </li>
        <li>
          <div className="grid gap-2">
            Generate the migration in the API project.
            {command(`${runner} vitnode db generate`)}
            Review it before applying it.
            {command(`${runner} vitnode db migrate`)}
          </div>
        </li>
        <li>Restart your app. {content.add.firstStep}</li>
      </ol>
    </article>
  )
}

export const AddSection = ({ content, plugin }: SetupProps) => {
  const [path, setPath] = useState<Path>('existing')
  const [copies, setCopies] = useState(0)
  const celebrate = () => setCopies((count) => count + 1)
  const { add, other } = content
  const guide = `${SITE_ORIGIN}/docs/${content.guide}`
  const install = `Follow AGENTS.md and ${guide}. Install @vitnode/${plugin.slug}@canary and register both web and API plugins. Generate the migration and ask before applying it. Check ${plugin.live} and walk me through AdminCP.`
  const prompts = {
    existing: `In this VitNode app: ${install}`,
    new: `Create a VitNode app named my-community with create-vitnode-app@canary. ${install}`,
  }

  return (
    <>
      <MigrationSection migration={content.migration} />
      <section aria-labelledby="plugin-add" className="ps-build" id="add">
        <div className="ps-wrap ps-block">
          <div className="ps-copy">
            <BlockEyebrow Icon={Terminal}>How to install</BlockEyebrow>
            <h2 id="plugin-add">
              <Marked mark={add.mark} title={add.title} />
            </h2>
            <p>{add.text}</p>
            <Segmented<Path>
              className="w-fit"
              label="Setup scenario"
              onChange={setPath}
              options={paths}
              value={path}
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <article className="ps-sheet flex min-w-0 flex-col gap-5">
              <h3 className="flex items-center gap-2 text-xl font-semibold text-balance">
                <Bot aria-hidden /> Ask your AI agent
              </h3>
              <Stack className="bg-primary/10 text-foreground rounded-2xl rounded-bl-sm p-4 text-sm leading-relaxed wrap-anywhere sm:p-5 sm:text-base">
                {paths.map(({ value }) => (
                  <Layer key={value} shown={path === value}>
                    {prompts[value]}
                  </Layer>
                ))}
              </Stack>
              <CopyButton
                className="ps-action w-fit min-w-40"
                content={prompts[path]}
                key={path}
                onCopiedChange={(copied) => {
                  if (copied) celebrate()
                }}
                size="lg"
                variant="default"
              >
                Copy prompt
              </CopyButton>
              <div className="mt-auto flex flex-col items-center gap-4">
                {add.pet.kind === 'knock' ? (
                  <KnockOnButtons copies={copies} cut={add.pet.perch} />
                ) : (
                  <ReactorPet celebrateKey={copies} className="h-44 w-38" />
                )}
                <p className="text-muted-foreground text-center text-sm leading-relaxed text-pretty">
                  {add.caption}
                </p>
              </div>
            </article>
            <ManualSteps
              content={content}
              onCopy={celebrate}
              path={path}
              plugin={plugin}
            />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <Link
              className="ps-link"
              params={{ _splat: content.guide }}
              to="/docs/$"
            >
              <BookOpen aria-hidden /> Read the {plugin.name} guide
            </Link>
            <a
              className="ps-link"
              href={content.source}
              rel="noopener noreferrer"
              target="_blank"
            >
              <GitHubIcon /> Source on GitHub
            </a>
          </div>
          <div className="divide-y border-y">
            {add.faq.map((item) => (
              <details className="group" key={item.key}>
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <ChevronDown
                    aria-hidden
                    className="size-5 shrink-0 group-open:rotate-180 motion-safe:transition-transform"
                  />
                </summary>
                <p className="text-muted-foreground max-w-3xl pb-5 leading-relaxed text-pretty">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl leading-relaxed text-pretty">{other.line}</p>
            <Link
              className="ps-link"
              params={{ slug: other.slug }}
              to="/plugins/$slug"
            >
              {other.link}
              <ArrowRight aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
