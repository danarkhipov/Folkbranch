import { createHash as nodeHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createHash } from '../lib/browser-demo/worker-crypto'

describe('browser fact identifiers', () => {
  it('match server SHA-1 identifiers for Unicode and repeated updates', () => {
    for (const value of ['', 'birth\u00011900\u0001Москва', 'a'.repeat(300)]) {
      const browser = createHash('sha1').update(value.slice(0, 1)).update(value.slice(1)).digest('base64url')
      expect(browser).toBe(nodeHash('sha1').update(value).digest('base64url'))
    }
  })
})
