// What a notice offers to undo, and what ends the list of looks Ctrl+Z takes back.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { activateApiTransport } from '../lib/api-transport'
import { apiMade } from '../lib/client'
import { recordView, takeView } from '../lib/view-undo'

afterEach(() => vi.unstubAllGlobals())

describe('the browser demo', () => {
  it('offers undo only for what this call wrote', async () => {
    let history = [{ id: 'earlier', at: Date.now() - 1000 }]
    const stop = activateApiTransport(async (path, init) => {
      if (path === 'history?limit=1') return history
      const what = (init?.json as { what?: string } | undefined)?.what
      if (what === 'new') history = [{ id: 'mine', at: Date.now() }]
      // Typing on in one field adds to the same entry.
      if (what === 'more') history = [{ id: history[0].id, at: Date.now() }]
      return { ok: true }
    })
    try {
      const made = async (what: string) => (await apiMade('persons/x', { method: 'PATCH', json: { what } })).historyId
      expect(await made('nothing')).toBeNull()
      expect(await made('new')).toBe('mine')
      expect(await made('more')).toBe('mine')
      await new Promise((r) => setTimeout(r, 5))
      expect(await made('nothing')).toBeNull()
    } finally { stop() }
  })
})

describe('the look of the chart', () => {
  it.each(['stats/seen', 'me/assistant-shown', 'me/date-format', 'presence'])('is still taken back after %s', async (path) => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true }))
    recordView('turned over', () => {}, () => {})
    await apiMade(path, { method: 'POST', json: {} })
    expect(takeView(false)).toBe('turned over')
  })
  it('is left as it is after a change to the archive', async () => {
    // A change to the archive answers with the history entry it made.
    vi.stubGlobal('fetch', async () => Response.json({ ok: true }, { headers: { 'x-folkbranch-history': 'mine' } }))
    recordView('turned over', () => {}, () => {})
    await apiMade('persons/x', { method: 'PATCH', json: {} })
    expect(takeView(false)).toBeNull()
  })
})
