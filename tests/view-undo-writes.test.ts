// The chart's own undo (turned over, groups, a branch) is dropped only by a change to the archive, and a write in the demo
// offers Undo only for an entry it made itself.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activateApiTransport } from '@/lib/api-transport'
import { api, apiMade } from '@/lib/client'
import { HISTORY_HEADER } from '@/lib/sync/protocol'
import { archiveTouched, recordView, takeView } from '@/lib/view-undo'

const flip = () => recordView('Flip the chart', () => {}, () => {})
/** Whether there is a look to take back, left as it was. */
const hasView = () => { const there = takeView(false) !== null; if (there) takeView(true); return there }
const answer = (history?: string) => new Response('{}', { headers: history ? { [HISTORY_HEADER]: history } : {} })
let release = () => {}

beforeEach(() => archiveTouched())
afterEach(() => vi.unstubAllGlobals())

describe('the look of the chart and the writes of the page', () => {
  it('stays undoable after a write that changed nothing in the archive (a personal setting)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer()))
    flip()
    await api('me/assistant-shown', { method: 'PUT', json: { on: false } })
    expect(hasView()).toBe(true)
  })

  it('is dropped by a write that made a history entry', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer('h1')))
    flip()
    await api('persons/p1', { method: 'PATCH', json: {} })
    expect(hasView()).toBe(false)
  })

  it('keeps what was changed while the write was still on its way', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((done) => { release = () => done(answer('h2')) })))
    const write = api('persons/p1', { method: 'PATCH', json: {} })
    flip()
    release()
    await write
    expect(hasView()).toBe(true)
  })

  it('in the in-page demo, a write that made no entry names none', async () => {
    const stop = activateApiTransport(async (path) => (path === 'history?limit=1' ? [{ id: 'someone-elses', at: Date.now() - 60_000 }] : { ok: true }))
    try {
      flip()
      expect((await apiMade('persons/p1', { method: 'PATCH', json: {} })).historyId).toBeNull()
      expect(hasView()).toBe(true)
    } finally { stop() }
  })

  it('in the in-page demo, a write that made an entry names it', async () => {
    let newest = { id: 'before', at: Date.now() - 60_000 }
    const stop = activateApiTransport(async (path) => {
      if (path === 'history?limit=1') return [newest]
      newest = { id: 'mine', at: Date.now() }
      return {}
    })
    try {
      expect((await apiMade('persons', { json: {} })).historyId).toBe('mine')
    } finally { stop() }
  })
})
