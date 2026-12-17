import type { NitroModule } from 'nitro/types'

import { globSync } from 'node:fs'
import { join } from 'node:path'

import {
  DOCS_PAGE_TREE_PATH,
  DOCS_ROUTE,
  DOCS_SEARCH_DATA_PATH,
  markdownAssetPath,
} from './asset-path.ts'

const DOCS_CONTENT_DIRECTORY = join(import.meta.dirname, '../../content/docs')

const docsPathFromFile = (file: string): string => {
  const slugs = file
    .replace(/\.mdx$/, '')
    .split(/[\\/]/)
    .filter((segment) => !/^\(.+\)$/.test(segment))

  if (slugs.at(-1) === 'index') slugs.pop()

  return [DOCS_ROUTE, ...slugs].join('/')
}

export const docsPrerenderPaths = (cloudflare = false): string[] => {
  const paths = globSync('**/*.mdx', { cwd: DOCS_CONTENT_DIRECTORY })
    .map(docsPathFromFile)
    .filter((path) => path !== DOCS_ROUTE)

  return [
    ...paths,
    ...(cloudflare ? paths.map((path) => `${path}.md`) : []),
    DOCS_SEARCH_DATA_PATH,
    DOCS_PAGE_TREE_PATH,
    '/llms.txt',
    '/llms-full.txt',
  ]
}

export const docsMarkdownAssets: NitroModule = {
  name: 'docs:markdown-assets',
  setup: (nitro) => {
    nitro.hooks.hook('prerender:generate', (route) => {
      if (route.route.startsWith('/docs/') && route.route.endsWith('.md')) {
        route.fileName = markdownAssetPath(route.route)
      }
    })
  },
}
