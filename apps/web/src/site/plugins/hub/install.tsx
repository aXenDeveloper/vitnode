import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import { ArrowUpRight, Bot, Terminal } from 'lucide-react'

import { HomePet } from '@/site/home/home-pet'

import type { ShelfPlugin } from './content'

import { addCommand, SHELF_PLUGINS } from './content'

const Command = ({ command }: { command: string }) => (
  <div className="bg-muted text-foreground flex min-h-16 min-w-0 items-center justify-between gap-2 rounded-xl py-1 pr-1 pl-4">
    <code className="text-sm leading-relaxed wrap-anywhere">{command}</code>
    <CopyButton
      aria-label={`Copy ${command}`}
      className="size-11 shrink-0"
      content={command}
      size="icon"
      variant="ghost"
    />
  </div>
)

/** "Add a plugin": the picked official plugin as an AI agent prompt and as manual steps. */
export const HubInstall = ({
  plugin,
  select,
}: {
  plugin: ShelfPlugin
  select: (plugin: ShelfPlugin) => void
}) => {
  const { name, slug, live } = plugin
  const guide = `/docs/guides/${slug}`
  const prompt = `Add @vitnode/${slug}@canary to my VitNode app. Follow https://vitnode.com${guide} and the project instructions. Register the web and API plugins. Generate the migration and ask before applying it. Check that ${live} works and show me what to do in AdminCP.`
  return (
    <section
      aria-labelledby="install-title"
      className="ps-wrap ps-block py-20 lg:py-28"
      id="add"
    >
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="ps-copy">
          <h2 id="install-title">
            Add a plugin. <span>Two ways.</span>
          </h2>
          <p>
            Choose your plugin. Ask an AI agent to set it up or follow the steps
            yourself.
          </p>
        </div>
        <div
          aria-label="Plugin to install"
          className="ps-segments"
          role="group"
        >
          {SHELF_PLUGINS.map((item) => (
            <button
              aria-pressed={plugin === item}
              key={item.slug}
              onClick={() => select(item)}
              type="button"
            >
              <item.Icon aria-hidden />
              {item.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <article className="ps-sheet flex min-w-0 flex-col gap-5">
          <h3 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-balance">
            <Bot aria-hidden />
            Ask your AI agent
          </h3>
          <p className="text-muted-foreground leading-relaxed">
            Open your VitNode project in your coding agent. Paste this prompt
            and review the changes.
          </p>
          <div className="bg-primary/10 text-foreground rounded-2xl rounded-bl-sm p-5 leading-relaxed wrap-anywhere">
            <p className="ps-arrive" key={slug}>
              {prompt}
            </p>
          </div>
          <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
            <HomePet className="h-20 w-18" state="coding" />
            <CopyButton
              className="ps-action min-w-40"
              content={prompt}
              key={slug}
              size="lg"
              variant="default"
            >
              Copy prompt
            </CopyButton>
          </div>
        </article>
        <article className="ps-sheet grid min-w-0 content-start gap-5">
          <h3 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-balance">
            <Terminal aria-hidden />
            Set up manually
          </h3>
          <ol className="grid min-w-0 gap-4 leading-relaxed">
            <li className="grid min-w-0 gap-2">
              1. Install the package in your app.
              <Command command={addCommand('npm', [slug])} key={slug} />
            </li>
            <li>
              2.{' '}
              <a
                className="font-medium underline underline-offset-4"
                href={guide}
              >
                Register {name} in the web and API configs.
              </a>
            </li>
            <li className="grid min-w-0 gap-2">
              3. Generate the migration in your API project.
              <Command command="npx vitnode db generate" />
            </li>
            <li className="grid min-w-0 gap-2">
              4. Review the migration, then apply it.
              <Command command="npx vitnode db migrate" />
            </li>
            <li>5. Restart your app and open AdminCP.</li>
          </ol>
          <a className="ps-link" href={guide}>
            Read the {name} guide <ArrowUpRight aria-hidden />
          </a>
        </article>
      </div>
    </section>
  )
}
