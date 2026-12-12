import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowUpRight, Bot, Check, Copy, Pencil, Terminal } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { PreviewView } from './studio-preview'

import { MakeCommand, ManagerSwitch } from './commands'
import { IDEAS } from './content'
import { StudioPreview, ViewSwitch } from './studio-preview'

const Prompt = ({ initialText }: { initialText: string }) => {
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
          <Pencil aria-hidden className="size-4" />
          Edit your prompt
        </span>
        <textarea
          className="h-46 w-full resize-y text-base leading-relaxed"
          onChange={(event) => {
            edit(event.target.value)
            setResult('ready')
          }}
          value={text}
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <button
          className={cn(buttonVariants({ size: 'lg' }), 'ps-action')}
          disabled={!text.trim()}
          onClick={() => void copy()}
          type="button"
        >
          {result === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">
            {result === 'copied' ? 'Prompt copied' : 'Copy prompt'}
          </span>
        </button>
        <a className="ps-link" href="/llms-full.txt">
          Docs for agents <ArrowUpRight aria-hidden />
        </a>
      </div>
      {result === 'error' && (
        <p role="alert">Select the prompt above and copy it manually.</p>
      )}
    </div>
  )
}

const Generator = ({ initialName }: { initialName: string }) => {
  const [name, setName] = useState(initialName)
  const slug = name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
  return (
    <div className="grid min-w-0 content-start gap-5">
      <label className="grid gap-2 font-medium">
        Plugin name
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
        <p role="status">Enter a name with letters or numbers.</p>
      )}
      <p className="text-muted-foreground text-sm leading-relaxed">
        Run this from your VitNode workspace to create a starter plugin. You add
        the features.
      </p>
      <a className="ps-link" href="/docs/guides/first-plugin">
        Build your first plugin <ArrowUpRight aria-hidden />
      </a>
    </div>
  )
}

/** "Build your own": example ideas as editable agent prompts or a generator command, beside a working preview. */
export const HubBuilder = () => {
  const [active, select] = useState(0)
  const [view, setView] = useState<PreviewView>('public')
  const [generator, toggle] = useState(false)
  const idea = IDEAS[active]
  return (
    <section aria-labelledby="build-title" className="ps-build" id="build">
      <div className="ps-wrap ps-block">
        <div className="ps-copy">
          <span className="ps-label">
            <Bot aria-hidden />
            Build your own
          </span>
          <h2 id="build-title">
            What’s missing <span>in your app?</span>
          </h2>
          <p>
            Try an idea. Tailor the prompt for your AI coding agent. Your plugin
            can use the accounts and permissions you already have.
          </p>
        </div>
        <div aria-label="Example plugins" className="ps-ideas" role="group">
          {IDEAS.map(({ Icon, label, key }, index) => (
            <button
              aria-pressed={index === active}
              key={key}
              onClick={() => select(index)}
              type="button"
            >
              <Icon aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <div className="ps-split">
          <div className="grid min-w-0 content-start gap-5">
            <div aria-label="Build method" className="ps-segments" role="group">
              <button
                aria-pressed={!generator}
                onClick={() => toggle(false)}
                type="button"
              >
                <Bot aria-hidden />
                AI prompt
              </button>
              <button
                aria-pressed={generator}
                onClick={() => toggle(true)}
                type="button"
              >
                <Terminal aria-hidden />
                Generator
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
                Interactive example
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
