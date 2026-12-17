import assert from 'node:assert/strict'
import { it } from 'node:test'

import { collectDocsText } from '../docs/collect-text.ts'

it('loads only one pair of pages at a time and joins in source order', async () => {
  const started: number[] = []
  let finishFirst!: (text: string) => void
  const first = new Promise<string>((resolve) => {
    finishFirst = resolve
  })
  const text = collectDocsText([1, 2, 3], async (id) => {
    started.push(id)
    return id === 1 ? first : Promise.resolve(String(id))
  })

  assert.deepEqual(started, [1, 2])
  finishFirst('1')
  assert.equal(await text, '1\n\n2\n\n3')
})

it('stops loading subsequent pages if a page fails', async () => {
  const started: number[] = []
  const text = collectDocsText([1, 2, 3], async (id) => {
    started.push(id)
    if (id === 2) throw new Error('page failed')
    return Promise.resolve(String(id))
  })

  await assert.rejects(text, /page failed/)
  assert.deepEqual(started, [1, 2])
})
