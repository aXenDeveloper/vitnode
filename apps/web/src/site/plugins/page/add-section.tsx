import { Link } from '@tanstack/react-router'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import { AppWindowIcon } from '@vitnode/core/icons/app-window'
import { ArrowRightIcon } from '@vitnode/core/icons/arrow-right'
import { BookOpenIcon } from '@vitnode/core/icons/book-open'
import { CaretDownIcon } from '@vitnode/core/icons/caret-down'
import { FolderPlusIcon } from '@vitnode/core/icons/folder-plus'
import { RobotIcon } from '@vitnode/core/icons/robot'
import { TerminalIcon } from '@vitnode/core/icons/terminal'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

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
import { BlockEyebrow, Layer, Segmented, Stack } from './parts'
import { KnockOnButtons } from './pets/knock'
import { ReactorPet } from './pets/reactor'

const paths = [
  { Icon: AppWindowIcon, value: 'existing' },
  { Icon: FolderPlusIcon, value: 'new' },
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
  const t = useTranslations('site.plugins.page.add')
  const [manager] = usePackageManager()
  const runner = runners[manager]
  const command = (value: string) => (
    <InstallCommand
      className="w-full"
      command={value}
      copiedLabel={t('copied')}
      copyLabel={t('copy', { command: value })}
      isMultiline
      key={value}
      onCopy={onCopy}
    />
  )

  return (
    <article className="ps-sheet flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-xl font-semibold text-balance">
          <TerminalIcon aria-hidden /> {t('manual')}
        </h3>
        <ManagerSwitch />
      </div>
      <ol className="grid min-w-0 list-decimal leading-relaxed gap-4 ps-5 marker:text-muted-foreground">
        <li>
          <Stack>
            <Layer className="grid gap-2" shown={path === 'new'}>
              {t('create')}
              {command(`${CREATE_APP_COMMANDS[manager]} my-community`)}
            </Layer>
            <Layer className="grid content-center" shown={path === 'existing'}>
              {t('open')}
            </Layer>
          </Stack>
        </li>
        <li>
          <div className="grid gap-2">
            {t('install')}
            {command(addCommand(manager, plugin.slug))}
          </div>
        </li>
        <li>
          {t.rich('register', {
            guide: (chunks) => (
              <Link
                className="font-medium underline underline-offset-4"
                params={{ _splat: content.guide }}
                to="/docs/$"
              >
                {chunks}
              </Link>
            ),
          })}
        </li>
        <li>
          <div className="grid gap-2">
            {t('generate')}
            {command(`${runner} vitnode db generate`)}
            {t('review')}
            {command(`${runner} vitnode db migrate`)}
          </div>
        </li>
        <li>
          {t('restart')} {content.add.firstStep}
        </li>
      </ol>
    </article>
  )
}

export const AddSection = ({ content, plugin }: SetupProps) => {
  const t = useTranslations('site.plugins.page.add')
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
            <BlockEyebrow Icon={TerminalIcon}>{t('eyebrow')}</BlockEyebrow>
            <h2 id="plugin-add">{add.title}</h2>
            <p>{add.text}</p>
            <Segmented<Path>
              className="w-fit"
              label={t('scenario')}
              onChange={setPath}
              options={paths.map((option) => ({
                ...option,
                label: t(`paths.${option.value}`),
              }))}
              value={path}
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <article className="ps-sheet flex min-w-0 flex-col gap-5">
              <h3 className="flex items-center gap-2 text-xl font-semibold text-balance">
                <RobotIcon aria-hidden /> {t('agent')}
              </h3>
              <Stack className="bg-primary/10 text-foreground rounded-2xl rounded-bl-sm p-4 text-sm leading-relaxed wrap-anywhere sm:p-5 sm:text-base">
                {paths.map(({ value }) => (
                  <Layer key={value} lang="en" shown={path === value}>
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
                {t('copy_prompt')}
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
              <BookOpenIcon aria-hidden /> {t('guide', { name: plugin.name })}
            </Link>
            <a
              className="ps-link"
              href={content.source}
              rel="noopener noreferrer"
              target="_blank"
            >
              <GitHubIcon /> {t('source')}
            </a>
          </div>
          <div className="divide-y border-y">
            {add.faq.map((item) => (
              <details className="mk-fold group" key={item.key}>
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <CaretDownIcon
                    aria-hidden
                    className="size-5 shrink-0 group-open:rotate-180 motion-safe:transition-transform"
                  />
                </summary>
                <div>
                  <p className="text-muted-foreground max-w-3xl pb-5 leading-relaxed text-pretty">
                    {item.answer}
                  </p>
                </div>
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
              <ArrowRightIcon aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
