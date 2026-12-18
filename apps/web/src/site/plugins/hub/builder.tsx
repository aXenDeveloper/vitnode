import {
  ActionSwapIcon,
  ActionSwapText,
} from '@vitnode/core/components/ui/action-swap'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { ArrowUpRightIcon } from '@vitnode/core/icons/arrow-up-right'
import { CheckIcon } from '@vitnode/core/icons/check'
import { CopyIcon } from '@vitnode/core/icons/copy'
import { PencilIcon } from '@vitnode/core/icons/pencil'
import { RobotIcon } from '@vitnode/core/icons/robot'
import { TerminalIcon } from '@vitnode/core/icons/terminal'
import { cn } from 'cn'
import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'

import type { PreviewView } from './studio-preview'

import { MakeCommand, ManagerSwitch } from './commands'
import { IDEAS } from './content'
import { StudioPreview, ViewSwitch } from './studio-preview'

const Prompt = ({ initialText }: { initialText: string }) => {
  const t = useTranslations('site.plugins.hub.builder')
  const [text, edit] = useState(initialText)
  const [result, setResult] = useState<'copied' | 'error' | 'ready'>('ready')
  useEffect(() => {
    if (result !== 'copied') return
    const timer = window.setTimeout(() => setResult('ready'), 1500)
    return () => window.clearTimeout(timer)
  }, [result])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setResult('copied')
    } catch {
      setResult('error')
    }
  }
  return (
    <div className="grid gap-4">
      <label className="ps-prompt">
        <span className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
          <PencilIcon aria-hidden className="size-4" />
          {t('edit_prompt')}
        </span>
        <textarea
          className="h-46 w-full resize-y text-base leading-relaxed"
          lang="en"
          onChange={(event) => {
            edit(event.target.value)
            setResult('ready')
          }}
          value={text}
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <button
          className={cn(buttonVariants({ size: 'lg' }), 'ps-action min-w-44')}
          disabled={!text.trim()}
          onClick={() => void copy()}
          type="button"
        >
          <ActionSwapIcon value={result}>
            {result === 'copied' ? (
              <CheckIcon aria-hidden />
            ) : (
              <CopyIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <span aria-live="polite">
            <ActionSwapText value={result}>
              {t(result === 'copied' ? 'prompt_copied' : 'copy_prompt')}
            </ActionSwapText>
          </span>
        </button>
        <a className="ps-link" href="/llms-full.txt">
          {t('agent_docs')} <ArrowUpRightIcon aria-hidden />
        </a>
      </div>
      {result === 'error' && <p role="alert">{t('copy_manually')}</p>}
    </div>
  )
}

const Generator = ({ initialName }: { initialName: string }) => {
  const t = useTranslations('site.plugins.hub.builder')
  const [name, setName] = useState(initialName)
  const slug = name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
  return (
    <div className="grid min-w-0 content-start gap-5">
      <label className="grid gap-2 font-medium">
        {t('name')}
        <input
          className="bg-card text-card-foreground h-12 min-w-0 rounded-xl border px-4 text-base"
          maxLength={28}
          onChange={(event) => setName(event.target.value)}
          value={name}
        />
      </label>
      <ManagerSwitch />
      {slug ? (
        <MakeCommand key={slug} name={slug} />
      ) : (
        <p role="status">{t('name_invalid')}</p>
      )}
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t('generator_note')}
      </p>
      <a className="ps-link" href="/docs/guides/first-plugin">
        {t('first_plugin')} <ArrowUpRightIcon aria-hidden />
      </a>
    </div>
  )
}

/** "Build your own": example ideas as editable agent prompts or a generator command, beside a working preview. */
export const HubBuilder = () => {
  const t = useTranslations('site.plugins.hub.builder')
  const tIdeas = useTranslations('site.plugins.hub.ideas')
  const [active, select] = useState(0)
  const [view, setView] = useState<PreviewView>('public')
  const [generator, toggle] = useState(false)
  const idea = IDEAS[active]
  return (
    <section aria-labelledby="build-title" className="ps-build" id="build">
      <div className="ps-wrap ps-block">
        <div className="ps-copy">
          <h2 id="build-title">{t('title')}</h2>
          <p>{t('lead')}</p>
        </div>
        <div aria-label={t('examples')} className="ps-ideas" role="group">
          {IDEAS.map(({ Icon, key }, index) => (
            <button
              aria-pressed={index === active}
              key={key}
              onClick={() => select(index)}
              type="button"
            >
              <Icon aria-hidden />
              {tIdeas(`${key}.label`)}
            </button>
          ))}
        </div>
        <div className="ps-split">
          <div className="grid min-w-0 content-start gap-5">
            <div aria-label={t('method')} className="ps-segments" role="group">
              <button
                aria-pressed={!generator}
                onClick={() => toggle(false)}
                type="button"
              >
                <RobotIcon aria-hidden />
                {t('ai_prompt')}
              </button>
              <button
                aria-pressed={generator}
                onClick={() => toggle(true)}
                type="button"
              >
                <TerminalIcon aria-hidden />
                {t('generator')}
              </button>
            </div>
            {IDEAS.map((entry) => (
              <div hidden={entry !== idea} key={entry.key}>
                <div hidden={generator}>
                  <Prompt initialText={entry.prompt} />
                </div>
                <div hidden={!generator}>
                  <Generator initialName={entry.name} />
                </div>
              </div>
            ))}
          </div>
          <div className="ps-live">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground text-sm font-medium">
                {t('interactive')}
              </span>
              <ViewSwitch onChange={setView} view={view} />
            </div>
            <StudioPreview idea={idea} view={view} />
          </div>
        </div>
      </div>
    </section>
  )
}
