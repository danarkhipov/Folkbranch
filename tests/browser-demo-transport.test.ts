import { afterEach, describe, expect, it, vi } from 'vitest'
import { activateApiTransport } from '../lib/api-transport'
import { api, matchesGraph } from '../lib/client'
import { browserDemoTransport } from '../lib/browser-demo/api-transport'
import type { BrowserDemoClient } from '../lib/browser-demo/client'

afterEach(() => vi.unstubAllGlobals())

describe('browser demo API boundary', () => {
  it('never falls back to the server when a local action is unavailable', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const release = activateApiTransport(async () => { throw Object.assign(new Error('Unavailable'), { status: 404 }) })
    try {
      await expect(api('not-implemented')).rejects.toMatchObject({ status: 404 })
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      release()
    }
  })

  it('uses the server again after the demo transport is released', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }, { headers: { ETag: '"rev1"' } }))
    vi.stubGlobal('fetch', fetch)
    const release = activateApiTransport(async () => ({ local: true }))
    await expect(api('graph')).resolves.toEqual({ local: true })
    release()
    const graph = await api('graph')
    expect(graph).toEqual({ ok: true })
    expect(matchesGraph(graph, '"rev1"')).toBe(true)
    expect(matchesGraph(graph, '"rev2"')).toBe(false)
    expect(matchesGraph({ ...graph }, '"rev1"')).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('refuses a multipart story locally without sending the recording to the server', async () => {
    const fetch = vi.fn()
    const request = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const release = activateApiTransport(browserDemoTransport({ request } as unknown as BrowserDemoClient))
    try {
      const form = new FormData()
      form.set('story', 'private text')
      await expect(api('stories', { method: 'POST', body: form })).rejects.toMatchObject({ status: 404 })
      expect(fetch).not.toHaveBeenCalled()
      expect(request).not.toHaveBeenCalled()
    } finally {
      release()
    }
  })
})
