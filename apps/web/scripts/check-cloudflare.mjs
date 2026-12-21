import assert from 'node:assert/strict'
import { globSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import {
  DOCS_PAGE_TREE_PATH,
  DOCS_SEARCH_DATA_PATH,
  markdownAssetPath,
} from '../src/docs/asset-path.ts'
import { docsPrerenderPaths } from '../src/docs/prerender.ts'

const output = join(import.meta.dirname, '..', '.output')
const server = join(output, 'server')
const asset = (path) => join(output, 'public', path)
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const config = json(join(server, 'wrangler.json'))
assert.ok(config.compatibility_flags.includes('new_module_registry'))
assert.equal(config.no_bundle, true)
assert.equal(config.upload_source_maps, false)
assert.equal(config.assets.binding, 'ASSETS')

// Check the final output after both VitNode and Nitro have written their rules.
const headers = readFileSync(asset('/_headers'), 'utf8').toLowerCase()
assert.match(headers, /\/_markdown\/\*\s+x-robots-tag: noindex/)
const globalRule = headers
  .split(/^\/\*\s*$/m)[1]
  ?.split(/^(?=\/|https:\/\/)/m)[0]
assert.ok(globalRule, 'Missing Cloudflare static security headers')
for (const name of [
  'content-security-policy',
  'permissions-policy',
  'referrer-policy',
  'strict-transport-security',
  'x-content-type-options',
  'x-frame-options',
]) {
  assert.ok(globalRule.includes(`${name}: `), `Missing ${name} in _headers`)
}

const markdown = docsPrerenderPaths(true).filter((path) => path.endsWith('.md'))
assert.ok(markdown.length > 0)
for (const path of [
  '/llms.txt',
  '/llms-full.txt',
  ...markdown.map(markdownAssetPath),
]) {
  assert.ok(statSync(asset(path)).size > 0, `Empty asset ${path}`)
}

const tree = json(asset(DOCS_PAGE_TREE_PATH))
assert.ok(tree.pageTree && Object.keys(tree.icons).length)
const search = json(asset(DOCS_SEARCH_DATA_PATH))
const indexed = new Set(search.map(({ url }) => url))
for (const path of markdown) {
  assert.ok(indexed.has(path.slice(0, -3)), `Missing index entry for ${path}`)
}

// Keep headroom for Wrangler metadata and additional module types.
const modules = globSync('**/*.{mjs,js,wasm}', { cwd: server })
assert.ok(modules.length < 4500, `Worker grew to ${modules.length} modules`)
// oxlint-disable-next-line no-console
console.log(
  `Checked ${modules.length} Worker modules and ${markdown.length} docs pages.`,
)
