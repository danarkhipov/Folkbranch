import { afterEach, describe, expect, it, vi } from 'vitest'
import { activateApiTransport } from '../lib/api-transport'
import { startSync, sync } from '../lib/sync'

describe('browser demo sync boundary', () => {
  afterEach(() => vi.restoreAllMocks())
  it('sends an edit only to the local worker and permits undo of that edit', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const local = vi.fn().mockResolvedValue({ result: { id: 'p' }, historyId: 'history-1' })
    const stop = activateApiTransport(local)
    try {
      expect(startSync('demo')).toBeUndefined()
      let changeId = ''
      const payload = { id: 'p', patch: { givenName: 'Private' } }
      const answer = await sync.mutate('person', 'update', payload, { key: 'person:p', onKept: id => { changeId = id } })
      expect(answer).toMatchObject({ status: 'applied', historyId: 'history-1' })
      expect(local).toHaveBeenCalledWith('local-sync', { method: 'POST', json: { entity: 'person', op: 'update', payload } })
      const undo = vi.fn().mockResolvedValue({})
      expect(await sync.undo(changeId, undo)).toBe('undone')
      expect(undo).toHaveBeenCalledWith('history-1')
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally { stop() }
  })
  it('reports a local conflict instead of falling back to the server', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const stop = activateApiTransport(async () => { throw Object.assign(new Error('changed'), { status: 409 }) })
    try {
      const answer = await sync.mutate('page', 'delete', { id: 'p' }, { key: 'page:p' })
      expect(answer).toMatchObject({ status: 'refused', error: 'changed', httpStatus: 409 })
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally { stop() }
  })
})
