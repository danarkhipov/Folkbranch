// lib/util/stored.ts: the one way the browser's own choices are kept. Storage that refuses (a private window, a full
// disk, the server) never throws and never loses the choice for this page; what is written is the same JSON the older
// hand-written stores wrote under the same keys, so choices saved by earlier builds still read back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function memoryStorage(fail = false) {
  const data = new Map<string, string>()
  const no = () => { throw new DOMException('denied', 'SecurityError') }
  return {
    data,
    getItem: (k: string) => (fail ? no() : data.get(k) ?? null),
    setItem: (k: string, v: string) => (fail ? no() : void data.set(k, String(v))),
    removeItem: (k: string) => (fail ? no() : void data.delete(k)),
  }
}
let storage = memoryStorage()
beforeEach(() => { vi.resetModules(); storage = memoryStorage(); vi.stubGlobal('localStorage', storage) })
afterEach(() => { vi.unstubAllGlobals() })

describe('readStored, writeStored, removeStored', () => {
  it('reads, writes and removes, and says when the browser does not keep a value', async () => {
    const { readStored, removeStored, writeStored } = await import('../lib/util/stored')
    expect(readStored('k')).toBeNull()
    expect(writeStored('k', 'v')).toBe(true)
    expect(readStored('k')).toBe('v')
    removeStored('k')
    expect(readStored('k')).toBeNull()
    vi.stubGlobal('localStorage', memoryStorage(true))
    expect(readStored('k')).toBeNull()
    expect(writeStored('k', 'v')).toBe(false)
    expect(() => removeStored('k')).not.toThrow()
    vi.unstubAllGlobals()
    expect(readStored('k')).toBeNull() // no storage at all, as on the server
  })
})

describe('storedValue', () => {
  it('parses once, keeps one snapshot, saves JSON and tells each listener until it leaves', async () => {
    const { storedValue } = await import('../lib/util/stored')
    storage.data.set('n', '{"a":1}')
    const parse = vi.fn((raw: string | null) => (raw ? JSON.parse(raw) : { a: 0 }) as { a: number })
    const s = storedValue('n', parse)
    expect(s.get()).toEqual({ a: 1 })
    expect(s.get()).toBe(s.get())
    expect(parse).toHaveBeenCalledTimes(1)
    const heard = vi.fn()
    const leave = s.subscribe(heard)
    s.set({ a: 2 })
    expect(heard).toHaveBeenCalledTimes(1)
    expect(storage.data.get('n')).toBe('{"a":2}')
    expect(s.get()).toEqual({ a: 2 })
    leave()
    s.set({ a: 3 })
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('keeps a choice for this page when the browser refuses to store it', async () => {
    vi.stubGlobal('localStorage', memoryStorage(true))
    const { storedValue } = await import('../lib/util/stored')
    const s = storedValue('n', (raw) => raw ?? 'default')
    expect(s.get()).toBe('default')
    const heard = vi.fn()
    s.subscribe(heard)
    expect(() => s.set('chosen')).not.toThrow()
    expect(s.get()).toBe('chosen')
    expect(heard).toHaveBeenCalledOnce()
  })
})

describe('the stores built on it keep their keys and saved shape', () => {
  it('chart and map layers', async () => {
    const chart = await import('../lib/chart-layers')
    chart.setChartLayers({ photos: false })
    expect(JSON.parse(storage.data.get('folkbranch.chart.layers.2')!)).toEqual({ ...chart.DEFAULT_CHART_LAYERS, photos: false })
    const map = await import('../lib/map-layers')
    map.setLayers({ routes: 'all' })
    expect(JSON.parse(storage.data.get('folkbranch.map.layers')!)).toEqual({ ...map.DEFAULT_LAYERS, routes: 'all' })
    // A new page starts from what was saved: a further change keeps the earlier one.
    vi.resetModules()
    const again = await import('../lib/chart-layers')
    again.setChartLayers({ dates: false })
    expect(JSON.parse(storage.data.get('folkbranch.chart.layers.2')!)).toEqual({ ...chart.DEFAULT_CHART_LAYERS, photos: false, dates: false })
  })

  it('the legend: open per view and the chosen tab, damaged values read as closed and unchosen', async () => {
    storage.data.set('folkbranch.legend.open', '{"map":true}')
    storage.data.set('folkbranch.legend.tab', 'not json')
    const legend = await import('../lib/legend-open')
    legend.setLegendOpen('chart', true)
    expect(JSON.parse(storage.data.get('folkbranch.legend.open')!)).toEqual({ chart: true, map: true })
    legend.setLegendTab('map', 'markers')
    expect(JSON.parse(storage.data.get('folkbranch.legend.tab')!)).toEqual({ chart: null, map: 'markers' })
    // Setting what is already chosen writes nothing.
    storage.data.delete('folkbranch.legend.open')
    legend.setLegendOpen('chart', true)
    expect(storage.data.has('folkbranch.legend.open')).toBe(false)
  })

  it('the assistant conversations', async () => {
    const chats = await import('../lib/chat-store')
    const msg = (text: string) => ({ id: text, role: 'user' as const, parts: [{ type: 'text' as const, text }] })
    chats.saveChat('u1', 'c1', [msg('Who was Anna?')])
    chats.saveChat('u1', 'c2', [msg('And Boris?')])
    expect(chats.loadChats('u1').map((c) => c.id)).toEqual(['c2', 'c1'])
    chats.forgetChat('u1', 'c2')
    expect(chats.loadChats('u1').map((c) => c.title)).toEqual(['Who was Anna?'])
    storage.data.set('folkbranch-chats:u1', '{broken')
    expect(chats.loadChats('u1')).toEqual([])
    vi.stubGlobal('localStorage', memoryStorage(true))
    expect(() => chats.saveChat('u1', 'c3', [msg('x')])).not.toThrow()
    expect(chats.loadChats('u1')).toEqual([])
  })
})
