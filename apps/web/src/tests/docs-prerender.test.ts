import assert from 'node:assert/strict'
import { it } from 'node:test'

import { docsPrerenderPaths } from '../docs/prerender.ts'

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
