import '@tanstack/react-start/server-only'

import type { Node, Root } from 'fumadocs-core/page-tree'

import { CONFIG } from '@vitnode/api/lib/config'
import { componentNameToIconName } from '@vitnode/api/lib/emoji-icon'
import { visit } from 'fumadocs-core/page-tree'

import type { DocsPageTreeIcons } from './page-tree'

import { DOCS_PAGE_TREE_PATH } from './asset-path'
import { readDocsAsset } from './assets.server'
import { memoizeDocsText } from './text-cache.server'

const iconNamesOf = (tree: Root) => {
  const names = new Set<string>()

  visit(tree, (node) => {
    if ('icon' in node && typeof node.icon === 'string') names.add(node.icon)
  })

  return names
}

const loadDocsPageTreeIcons = async (
  tree: Root,
): Promise<DocsPageTreeIcons> => {
  const { load } = await import('@vitnode/core/components/ui/icon-source')
  const entries = await Promise.all(
    [...iconNamesOf(tree)].map(async (name) => {
      const icon = await load(componentNameToIconName(name))
      if (!icon) {
        // oxlint-disable-next-line no-console
        console.warn(`[docs] Unknown Phosphor icon in the page tree: ${name}`)

        return []
      }

      return [[name, icon] as const]
    }),
  )

  return Object.fromEntries(entries.flat())
}

const treePathOf = (nodes: readonly Node[], url: string): Node[] | null => {
  for (const node of nodes) {
    if (node.type === 'page' && node.url === url) return [node]
    if (node.type !== 'folder') continue
    if (node.index?.url === url) return [node, node.index]

    const path = treePathOf(node.children, url)
    if (path) return [node, ...path]
  }

  return null
}

export const docsSection = (tree: Root, url: string) => {
  const [top] = treePathOf(tree.children, url) ?? []

  if (top?.type !== 'folder' || !top.root || typeof top.name !== 'string')
    return null

  // Older guides keep their /docs/dev URLs. Use the tab's own landing page.
  const landing = top.index ?? top.children.find((node) => node.type === 'page')
  return landing ? { title: top.name, url: landing.url } : null
}

// Both the serialized navigation and the icon nodes are build-time data.
const buildDocsPageTree = memoizeDocsText(async () => {
  const { source } = await import('./source.server')
  const tree = source.getPageTree()
  const [pageTree, icons] = await Promise.all([
    source.serializePageTree(tree),
    loadDocsPageTreeIcons(tree),
  ])

  return { icons, pageTree }
})

type DocsTree = Awaited<ReturnType<typeof buildDocsPageTree>>
let cachedTree: DocsTree | undefined

/** The Worker can serve a cold navigation without evaluating the icon modules. */
export const readDocsPageTree = async (): Promise<DocsTree> => {
  if (cachedTree) return cachedTree
  const asset = await readDocsAsset(CONFIG.web.origin, DOCS_PAGE_TREE_PATH)
  if (!asset) return await buildDocsPageTree()
  if (!asset.ok) throw new Error('Docs navigation unavailable')

  const tree: DocsTree = await asset.json()
  cachedTree = tree

  return tree
}
