import type { NitroModule } from 'nitro/types'

import { globSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'vite'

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

// Dynamic imports expose the entire MDX namespace. Only the prerenderer
// consumes the search index and processed Markdown. readDocsAsset always
// serves those from ASSETS (or returns 503) in workerd. Keep the actual page,
// frontmatter and table of contents available for runtime SSR.
export const workerDocsPage = (code: string, id: string) => {
  if (!code.includes('_markdown') || !code.includes('structuredData'))
    return null

  const statement = parseSync(id, code).program.body.at(-1)
  if (statement?.type !== 'ExportNamedDeclaration' || statement.source)
    return null

  const bindings = new Map(
    statement.specifiers.map(({ exported, start, end }) => [
      exported.type === 'Identifier' ? exported.name : exported.value,
      code.slice(start, end),
    ]),
  )
  if (
    !['_markdown', 'structuredData', 'frontmatter', 'toc', 'default'].every(
      (name) => bindings.has(name),
    )
  )
    return null

  bindings.delete('_markdown')
  bindings.delete('structuredData')
  const keep = [...bindings.values()]
  return {
    code: code.slice(0, statement.start) + `export { ${keep.join(', ')} };`,
    map: null,
  }
}

export const docsMarkdownAssets: NitroModule = {
  name: 'docs:markdown-assets',
  setup: (nitro) => {
    nitro.hooks.hook('build:config', ({ options }, { rolldown }) => {
      if (options.preset !== 'cloudflare-module' || !rolldown) return
      rolldown.plugins = [
        { name: 'docs:worker-pages', transform: workerDocsPage },
        rolldown.plugins,
      ]
    })
    nitro.hooks.hook('prerender:generate', (route) => {
      if (route.route.startsWith('/docs/') && route.route.endsWith('.md')) {
        route.fileName = markdownAssetPath(route.route)
      }
    })
  },
}
