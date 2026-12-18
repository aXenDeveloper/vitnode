import { CaretDownIcon } from '@phosphor-icons/react/ssr'

import { AgentCopy } from '@/site/home/sections/actions'

export const Brief = ({ request, task }: { request: string; task: string }) => {
  const instructions = [
    "Read the project's AGENTS.md if present. Use https://vitnode.com/llms.txt to find the docs you need. If needed, create a VitNode app with create-vitnode-app@canary and Turborepo enabled. Follow https://vitnode.com/docs/dev/plugins/create.",
    'Use the VitNode Content Engine (https://vitnode.com/docs/content-engine). Reuse VitNode accounts and permissions. Show me your plan before editing.',
    task,
    'Run the app locally and explain how to verify the result.',
  ].join('\n\n')

  return (
    <div className="vn-brief-links">
      <details className="mk-fold min-w-0" lang="en">
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 font-mono text-sm font-medium sm:text-base [&::-webkit-details-marker]:hidden">
          <CaretDownIcon
            aria-hidden
            className="size-4 shrink-0 motion-safe:transition-transform in-open:rotate-180"
            weight="duotone"
          />
          {request}
        </summary>
        <div>
          <p className="text-muted-foreground pb-3 text-sm leading-relaxed whitespace-pre-line wrap-anywhere">
            {instructions}
          </p>
        </div>
      </details>
      <AgentCopy key={request} prompt={`${request}\n\n${instructions}`} />
    </div>
  )
}
