import '@tanstack/react-start/server-only'

import type { Node, Root } from 'fumadocs-core/page-tree'

import { CONFIG } from '@vitnode/api/lib/config'
import { visit } from 'fumadocs-core/page-tree'

import type { DocsIconNode, DocsPageTreeIcons } from './page-tree'

import { DOCS_PAGE_TREE_PATH } from './asset-path'
import { readDocsAsset } from './assets.server'
import { memoizeDocsText, source } from './source.server'

const toComponentName = (iconName: string) =>
  iconName.replace(/(?:^|-)(\w)/g, (_, char: string) => char.toUpperCase())

const toDocsIconNode = (
  node: readonly (readonly [string, object, ...unknown[]])[],
): DocsIconNode =>
  node.map(([tag, attributes]) => [
    tag,
    Object.fromEntries(
      Object.entries(attributes).map(([name, value]) => [name, String(value)]),
    ),
  ])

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
  const { default: dynamicIconImports } =
    await import('lucide-react/dynamicIconImports.mjs')
  const iconImports = new Map(
    Object.entries(dynamicIconImports).map(([name, load]) => [
      toComponentName(name),
      load,
    ]),
  )

  const entries = await Promise.all(
    [...iconNamesOf(tree)].map(async (name) => {
      const load = iconImports.get(name)

      if (!load) {
        // oxlint-disable-next-line no-console
        console.warn(`[docs] Unknown Lucide icon in the page tree: ${name}`)

        return []
      }

      return [[name, toDocsIconNode((await load()).__iconData.node)] as const]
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

export const docsSectionTitle = (tree: Root, url: string) => {
  const [top] = treePathOf(tree.children, url) ?? []

  return top?.type === 'folder' && top.root && typeof top.name === 'string'
    ? top.name
    : undefined
}

// Both the serialized navigation and the icon nodes are build-time data.
const buildDocsPageTree = memoizeDocsText(async () => {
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
