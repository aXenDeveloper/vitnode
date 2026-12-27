import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const output = join(import.meta.dirname, '..', '.output')
const server = join(output, 'server')
const asset = (path) => join(output, 'public', path)
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const config = json(join(server, 'wrangler.json'))
assert.ok(config.compatibility_flags.includes('new_module_registry'))
assert.equal(config.no_bundle, true)
assert.equal(config.upload_source_maps, false)
assert.equal(config.assets.binding, 'ASSETS')

// VitNode writes static document headers only when Nitro prerenders HTML.
// Server-rendered pages get their headers from the request handler.
if (globSync('**/*.html', { cwd: asset('.') }).length) {
  const headers = readFileSync(asset('/_headers'), 'utf8').toLowerCase()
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
}

// Keep headroom for Wrangler metadata and additional module types.
const modules = globSync('**/*.{mjs,js,wasm}', { cwd: server })
assert.ok(modules.length < 4500, `Worker grew to ${modules.length} modules`)
// oxlint-disable-next-line no-console
console.log(`Checked ${modules.length} Worker modules.`)
