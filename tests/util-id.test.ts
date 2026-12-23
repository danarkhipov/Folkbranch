// lib/util/id.ts: the one id maker. No stored id's shape is validated (only a length cap), so any of its ids is accepted.
import { describe, expect, it } from 'vitest'
import { newId } from '@/lib/util/id'
import { newId as opsId } from '@/lib/ops/core'

describe('newId', () => {
  it('is 12 URL-safe characters and does not repeat', () => {
    const ids = new Set(Array.from({ length: 2000 }, newId))
    expect(ids.size).toBe(2000)
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/)
  })

  it('is the id the server makes too', () => {
    expect(opsId).toBe(newId)
  })
})
