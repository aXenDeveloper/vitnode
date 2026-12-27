import type { Folder } from 'fumadocs-core/page-tree'

import { CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import { VITNODE_WEBSITE_URL } from '@vitnode/core/lib/docs-links'
import { sharedPagePart } from '@vitnode/core/tanstack/view-transitions'
import { useTreePath } from 'fumadocs-ui/contexts/tree'
import {
  DocsDescription,
  DocsTitle,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/spacious/page'
import { Fragment } from 'react'

import type { DocsImplementation } from './implementation/schema'

import { ImplementationPromptActions } from './implementation/prompt-actions'

const markdownCache = new Map<string, string>()

const loadMarkdown = async (markdownUrl: string) => {
  const cached = markdownCache.get(markdownUrl)
  if (cached !== undefined) return cached

  const res = await fetch(markdownUrl)
  if (!res.ok) throw new Error(`Failed to load ${markdownUrl}: ${res.status}`)

  const markdown = await res.text()
  if (import.meta.env.PROD) markdownCache.set(markdownUrl, markdown)

  return markdown
}

const SectionPath = ({ folders }: { folders: Folder[] }) => (
  <p className="text-fd-primary flex flex-wrap items-center gap-1 text-sm font-medium [&_.fd-page-tree-item-name]:w-auto!">
    {folders.map((folder, index) => (
      <Fragment key={folder.$id ?? folder.index?.url}>
        {index > 0 && (
          <ChevronRight aria-hidden="true" className="size-3.5 opacity-60" />
        )}
        {folder.name}
      </Fragment>
    ))}
  </p>
)

export const DocsPageHeader = ({
  description,
  githubUrl,
  implementation,
  markdownUrl,
  title,
  url,
}: {
  description?: string
  githubUrl: string
  implementation?: DocsImplementation
  markdownUrl: string
  title: string
  url: string
}) => {
  const path = useTreePath()
  const icon = path.at(-1)?.icon
  const sectionPath = path.filter(
    (node): node is Folder => node.type === 'folder' && !node.root,
  )

  return (
    <div className="@container">
      <header className="flex flex-col gap-3 border-b pt-2 pb-6">
        {sectionPath.length > 0 && <SectionPath folders={sectionPath} />}
        <div className="flex items-center gap-3">
          {icon && (
            <span
              aria-hidden="true"
              className="bg-card text-fd-primary ring-border grid size-10 shrink-0 place-items-center rounded-lg shadow-xs ring-1 [&_svg]:size-5"
            >
              {icon}
            </span>
          )}
          <DocsTitle className="text-3xl tracking-tight text-balance wrap-anywhere">
            <span {...sharedPagePart('title')}>{title}</span>
          </DocsTitle>
        </div>
        <DocsDescription className="text-muted-foreground mb-0 max-w-prose text-base leading-relaxed text-pretty">
          {description}
        </DocsDescription>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {implementation && (
            <ImplementationPromptActions
              implementation={implementation}
              markdownUrl={markdownUrl}
              origin={VITNODE_WEBSITE_URL}
              title={title}
              url={url}
            />
          )}
          <CopyButton
            content={async () => await loadMarkdown(markdownUrl)}
            size="sm"
            variant="secondary"
          >
            Copy Markdown
          </CopyButton>
          <ViewOptionsPopover
            className={buttonVariants({ size: 'sm', variant: 'secondary' })}
            githubUrl={githubUrl}
            markdownUrl={markdownUrl}
          />
        </div>
      </header>
    </div>
  )
}
