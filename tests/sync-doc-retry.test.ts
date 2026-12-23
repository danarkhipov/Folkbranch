import * as Y from 'yjs'
import { expect, it, vi } from 'vitest'
import { openDoc } from '../lib/sync/doc-provider'

vi.mock('y-indexeddb', () => ({ IndexeddbPersistence: class { whenSynced = Promise.resolve(); destroy() {} } }))

it('keeps edits during Retry-After and sends them together when the server is ready', async () => {
  vi.useFakeTimers()
  const events = new EventTarget()
  vi.stubGlobal('EventSource', class {
    addEventListener = events.addEventListener.bind(events)
    close() {}
  })
  const writes: string[] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    if (body.update) {
      writes.push(body.update)
      if (writes.length === 1) return Response.json({}, { status: 429, headers: { 'Retry-After': '3' } })
    }
    return Response.json({})
  })
  const handle = openDoc('page', { id: 'a', name: 'a', color: '#aaa' }, () => {}, { quiet: true })
  try {
    await vi.advanceTimersByTimeAsync(0)
    events.dispatchEvent(new MessageEvent('init', { data: JSON.stringify({ epoch: 'one', update: 'AAA=', stateVector: 'AA==' }) }))
    handle.doc.getText('test').insert(0, 'a')
    await vi.advanceTimersByTimeAsync(200)
    handle.doc.getText('test').insert(1, 'b')
    await vi.advanceTimersByTimeAsync(2700)
    expect(writes).toHaveLength(1)
    expect(handle.pending()).toBe(true)
    await vi.advanceTimersByTimeAsync(300)
    expect(writes).toHaveLength(2)
    const synced = new Y.Doc()
    Y.applyUpdate(synced, Buffer.from(writes[1], 'base64'))
    expect(synced.getText('test').toString()).toBe('ab')
    synced.destroy()
    expect(handle.pending()).toBe(false)
  } finally {
    handle.destroy()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
