import assert from 'node:assert/strict'
import { it } from 'node:test'

import { docsPrerenderPaths, workerDocsPage } from '../docs/prerender.ts'

it('prerenders exactly one Markdown body per docs page on Cloudflare', () => {
  const local = docsPrerenderPaths()
  const edge = docsPrerenderPaths(true)
  const pages = local.filter(
    (path) => path.startsWith('/docs/') && !path.endsWith('.json'),
  )
  assert.ok(pages.length > 0)
  assert.deepEqual(
    edge.filter((path) => path.endsWith('.md')).sort(),
    pages.map((path) => `${path}.md`).sort(),
  )
  assert.equal(new Set(edge).size, edge.length)
})

it('keeps the SSR page and drops only the prerendered MDX data exports', async () => {
  const page = workerDocsPage(
    `const title = "Żółć 📖", body = () => title, search = {}, toc = [];
     export {body as _markdown, body as default, title as frontmatter,
       search as structuredData, toc, title as extra};`,
    'page.js',
  )
  assert.ok(page)
  const rendered: { default: () => string } = await import(
    `data:text/javascript,${encodeURIComponent(page.code)}`
  )
  assert.deepEqual(Object.keys(rendered).sort(), [
    'default',
    'extra',
    'frontmatter',
    'toc',
  ])
  assert.equal(rendered.default(), 'Żółć 📖')
  assert.equal(
    workerDocsPage(
      'const _markdown = {}; export {_markdown as structuredData}',
      'other.js',
    ),
    null,
  )
})
