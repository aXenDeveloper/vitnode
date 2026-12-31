import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { adminPrefill } from '../home/admin-prefill.ts'

const account = { email: 'demo@example.com', password: 'fixture' }

describe('demo AdminCP sign-in', () => {
  it('uses the seed on the local sign-in page', () => {
    assert.equal(adminPrefill('/admin', true, account), account)
    assert.equal(adminPrefill('/admin/', true, account), account)
    assert.equal(adminPrefill('/admin', true, undefined), undefined)
  })

  it('never sends the public member defaults to AdminCP', () => {
    assert.equal(adminPrefill('/admin', false, account), undefined)
    assert.equal(adminPrefill('/admin/', false, account), undefined)
  })

  it('leaves two-factor setup, member sign-in and other pages alone', () => {
    for (const path of ['/admin/two-factor', '/admin/core', '/login', '/']) {
      assert.equal(adminPrefill(path, true, account), undefined)
    }
  })
})
