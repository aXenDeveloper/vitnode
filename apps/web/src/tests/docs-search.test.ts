import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { DocsSearchPage } from '../docs/search-pages.ts'

import { searchDocsPages } from '../docs/search-pages.ts'

const page: DocsSearchPage = {
  breadcrumbs: ['Docs', 'Developers'],
  description: '',
  icon: 'book-open',
  sections: [{ heading: 'start', text: 'Install the framework' }],
  title: 'Get started',
  url: '/docs/dev',
}

describe('docs search in the browser and on the server', () => {
  it('can link directly to a matching section using only serialized data', () => {
    const [hit, section] = searchDocsPages([page], '  install  ')
    assert.equal(hit?.icon, 'book-open')
    assert.equal(hit?.url, '/docs/dev')
    assert.equal(section?.url, '/docs/dev#start')
  })

  it('applies the same query limit before matching any terms', () => {
    const query = 'a'.repeat(100)
    const pages = [{ ...page, title: query }]
    assert.deepEqual(
      searchDocsPages(pages, `  ${query} extra`),
      searchDocsPages(pages, query),
    )
    assert.equal(searchDocsPages(pages, query).length, 1)
    assert.deepEqual(searchDocsPages(pages, '   '), [])
  })
})
