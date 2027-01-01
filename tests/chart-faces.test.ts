// The keeper of the faces on the chart (lib/chart-faces.ts): once shown, a face stays until a better one is ready.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { faceKeeper, type FaceView } from '../lib/chart-faces'

class Img {
  parentNode: Host | null = null
  onload?: () => void; onerror?: () => void
  src = ''; naturalWidth = 0; naturalHeight = 0
  decode = async () => {}
  get size() { return +/s=(\d+)/.exec(this.src)![1] }
  remove() { this.parentNode?.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null }
}
class Host {
  dataset: Record<string, string | undefined> = {}
  children: Img[] = []
  append(i: Img) { i.remove(); this.children.push(i); i.parentNode = this }
}
const at = (k: number, x = 0): FaceView => ({ x, y: 0, k, w: 1000, h: 800, dpr: 2 })

let asked: Img[], code: number, limit: number | undefined
const keeper = () => faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never }, frame: (fn) => { setTimeout(fn, 16) }, status: async () => code, limit })
const settle = (ms = 200) => vi.advanceTimersByTimeAsync(ms)
const come = async (i: Img, width = i.size) => { i.naturalWidth = i.naturalHeight = width; i.onload!(); await settle() }
const hold = (k: ReturnType<typeof keeper>, id = 'a', x = 400, url = `/api/${id}?v=1`) => { const host = new Host(); const free = k.hold(host as never, { id, url, x, y: 300 }); return { host, free } }
beforeEach(() => { vi.useFakeTimers(); asked = []; code = 500; limit = undefined })
afterEach(() => { vi.useRealTimers() })

describe('faces on the chart', () => {
  it('a sharper copy waits for the chart to stand, and takes over without a gap', async () => {
    const k = keeper(), { host } = hold(k)
    k.look(at(0.5), false); await settle()
    expect(asked.map((i) => i.size)).toEqual([64])
    await come(asked[0])
    expect(host.dataset.here).toBe('')
    k.look(at(1), true); await settle()
    expect(asked.length).toBe(1)
    k.look(at(1), false); await settle()
    expect(asked.map((i) => i.size)).toEqual([64, 128])
    expect(host.children).toEqual([asked[0]])
    asked[1].naturalWidth = 128; asked[1].onload!()
    let least = 9
    for (let i = 0; i < 12; i++) { await vi.advanceTimersByTimeAsync(8); least = Math.min(least, host.children.length) }
    expect(least).toBe(1)
    expect(host.children).toEqual([asked[1]])
  })

  it('zooming out keeps the larger copy and asks for nothing', async () => {
    const k = keeper(), { host } = hold(k)
    k.look(at(1), false); await settle(); await come(asked[0])
    k.look(at(0.1), false); await settle()
    expect(asked.length).toBe(1)
    expect(host.children).toEqual([asked[0]])
  })

  it('a card taken off the page and put back has its face at once', async () => {
    const k = keeper(), one = hold(k)
    k.look(at(0.5), false); await settle(); await come(asked[0])
    one.free()
    expect(one.host.children).toHaveLength(0)
    const { host } = hold(k)
    expect(host.children).toEqual([asked[0]])
    expect(host.dataset.here).toBe('')
  })

  it('nothing is asked for outside the window, and the nearest to its middle come first', async () => {
    const k = keeper()
    for (const [id, x] of [['far', 5000], ['edge', 900], ['mid', 1000], ['left', 100]] as const) hold(k, id, x)
    k.look(at(0.5), false); await settle()
    expect(asked.map((i) => /api\/(\w+)/.exec(i.src)![1])).toEqual(['mid', 'edge', 'left'])
  })

  it('where the line can be used for it, those outside the window get a small copy last, three at a time, while the chart stands', async () => {
    const k = faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never }, frame: (fn) => { setTimeout(fn, 16) }, status: async () => code, spare: () => true })
    const { host } = hold(k, 'far', 5000)
    hold(k, 'further', 9000); hold(k, 'mid', 1000)
    const names = () => asked.map((i) => `${/api\/(\w+)/.exec(i.src)![1]} ${i.size}`)
    k.look(at(1), false); await settle()
    expect(names()).toEqual(['mid 128'])
    k.look(at(1), true); await come(asked[0])
    expect(names()).toEqual(['mid 128'])
    k.look(at(1), false); await settle()
    // Nearest first, as many at once as are left of three (one after another, three hundred took minutes on a slow line).
    expect(names()).toEqual(['mid 128', 'far 32', 'further 32'])
    await come(asked[1])
    expect(host.children).toEqual([asked[1]])
    expect(host.dataset.here).toBe('')
  })

  it('the faces of people not on the page yet come ahead, and are there the moment their cards come', async () => {
    const k = faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never }, frame: (fn) => { setTimeout(fn, 16) }, status: async () => code, spare: () => true })
    k.expect([{ id: 'ahead', url: '/api/ahead?v=1', x: 4000, y: 300 }])
    k.look(at(1), false); await settle()
    expect(asked.map((i) => i.size)).toEqual([32])
    await come(asked[0])
    const { host } = hold(k, 'ahead', 4000)
    expect(host.children).toEqual([asked[0]])
    expect(host.dataset.here).toBe('')
  })

  it('faces nobody sees yet wait until the page is left alone, and come when it is', async () => {
    let busy = 1500
    const k = faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never }, frame: (fn) => { setTimeout(fn, 16) }, status: async () => code, spare: () => true, lull: () => busy })
    const { host } = hold(k, 'far', 5000)
    k.look(at(1), false); await settle(600)
    expect(asked.length).toBe(0)
    busy = 0; await settle(1500)
    expect(asked.map((i) => i.size)).toEqual([32])
    // One that came in the middle of a stroke is held back as well, and put on the page afterwards.
    busy = 1000; await come(asked[0])
    expect(host.children).toEqual([])
    busy = 0; await settle(1200)
    expect(host.children).toEqual([asked[0]])
  })

  it('a copy that fails leaves the one there is, and is asked for a few times with growing pauses', async () => {
    const k = keeper(), { host } = hold(k)
    k.look(at(0.5), false); await settle(); await come(asked[0])
    k.look(at(1), false); await settle()
    for (let i = 0; i < 10; i++) { const last = asked.at(-1)!; if (last !== asked[0] && !last.naturalWidth) { last.naturalWidth = -1; last.onerror!() } await settle(70_000) }
    expect(asked.length).toBe(1 + 6)
    expect(host.children).toEqual([asked[0]])
    k.again(); await settle()
    expect(asked.length).toBe(8)
  })

  it('one the server does not have is not asked for again', async () => {
    code = 404
    const k = keeper(); hold(k)
    k.look(at(0.5), false); await settle(); asked[0].onerror!(); await settle(300_000)
    expect(asked.length).toBe(1)
  })

  it('a photo with no more detail is not asked for larger', async () => {
    const k = keeper(); hold(k)
    k.look(at(1), false); await settle(); await come(asked[0], 90)
    k.look(at(2.4), false); await settle()
    expect(asked.length).toBe(1)
  })

  it('a new photo of the same person takes over from the old; a photo taken off goes at once', async () => {
    const k = keeper(), one = hold(k)
    k.look(at(0.5), false); await settle(); await come(asked[0])
    one.free()
    const { host } = hold(k, 'a', 400, '/api/a?v=2')
    expect(host.children).toEqual([asked[0]])
    await settle(); await come(asked[1])
    expect(host.children).toEqual([asked[1]])
    k.forget('a')
    expect(host.children).toEqual([])
    expect(k.bytes()).toBe(0)
  })

  it('evicts even a single cached copy after its card unmounts under memory pressure', async () => {
    limit = 70_000
    const k = keeper(), a = hold(k, 'a')
    k.look(at(1), false); await settle(); await come(asked[0])
    a.free()
    const b = hold(k, 'b')
    await settle(); await come(asked[1])
    expect(b.host.children).toEqual([asked[1]])
    expect(k.bytes()).toBe(128 * 128 * 4)
    expect(hold(k, 'a').host.children).toEqual([])
    await settle()
    expect(asked[2].src).toContain('/api/a?')
  })

  it('reclaims a detached portrait after a pinch without waiting for another download', async () => {
    limit = 70_000
    const k = keeper(), a = hold(k, 'a'), b = hold(k, 'b')
    k.look(at(1), true); await settle(); await come(asked[0]); await come(asked[1])
    k.look(at(1), false); await settle()
    expect(k.bytes()).toBe(2 * 128 * 128 * 4)
    a.free(); await settle()
    expect(k.bytes()).toBe(128 * 128 * 4)
    expect(b.host.children).toEqual([asked[1]])
    expect(asked).toHaveLength(2)
  })

  it('releases opening portraits whose cards never mounted when the view changed', async () => {
    limit = 1
    const k = keeper()
    k.expect([{ id: 'far', url: '/api/far?v=1', x: 4000, y: 300 }], true)
    k.look(at(1), false); await settle(); await come(asked[0])
    expect(k.bytes()).toBe(32 * 32 * 4)
    k.expect([]); await settle()
    expect(k.bytes()).toBe(0)
    expect(asked).toHaveLength(1)
  })

  it('over the limit the far ones go back to their smallest copy, and nobody is left without one', async () => {
    limit = 200_000
    const k = keeper(), a = hold(k, 'a', 400), b = hold(k, 'b', 4000)
    k.look(at(0.5), false); await settle(); await come(asked[0])
    k.look(at(1), false); await settle(); await come(asked[1])
    k.look(at(0.5, -1500), false); await settle(); await come(asked[2])
    k.look(at(1.8, -7000), false); await settle(); await come(asked[3])
    expect(asked.map((i) => i.size)).toEqual([64, 128, 64, 256])
    expect(a.host.children).toEqual([asked[0]])
    expect(b.host.children).toEqual([asked[3]])
  })

  it('decodes even offscreen opening faces before their cards mount', async () => {
    const k = faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never },
      frame: (fn) => { setTimeout(fn, 16) }, status: async () => code,
      pack: async (list, size) => new Map(list.map(x => [x.id, `blob:${x.id}?s=${size}`])) })
    k.expect([{ id: 'far', url: '/api/far?v=1', x: 4000, y: 300 }], true)
    k.look(at(1), false)
    await settle()
    expect(k.pending()).toBe(1)
    expect(asked.map(i => i.size)).toEqual([32])
    await come(asked[0])
    expect(k.pending()).toBe(0)
    expect(hold(k, 'far', 4000).host.children).toEqual([asked[0]])
  })

  it('the faces in the window with nothing to show come in one answer, and each is put on the page as it is decoded', async () => {
    const calls: [string[], number][] = []
    const k = faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never }, frame: (fn) => { setTimeout(fn, 16) }, status: async () => code,
      pack: async (list, size) => { calls.push([list.map((x) => x.id), size]); return new Map(list.map((x) => [x.id, `blob:${x.id}?s=${size}`])) } })
    // The third card belongs to the next render batch. Its face should share this request, unlike the one outside.
    k.expect([{ id: 'c', url: '/api/c?v=1', x: 500, y: 300 }, { id: 'far', url: '/api/far?v=1', x: 4000, y: 300 }])
    const hosts = ['a', 'b'].map((id, n) => hold(k, id, 300 + n * 100).host)
    k.look(at(1), false); await settle()
    expect(calls.map(([ids, size]) => [ids.toSorted(), size])).toEqual([[['a', 'b', 'c'], 128]])
    expect(asked.map((i) => i.src).every((s) => s.startsWith('blob:'))).toBe(true)
    for (const i of asked) await come(i)
    hosts.push(hold(k, 'c', 500).host)
    expect(hosts.every((h) => h.children.length === 1)).toBe(true)
  })

  it('one left out of an answer of many is asked for alone, not in every answer again', async () => {
    const calls: string[][] = []
    const k = faceKeeper({ image: () => { const i = new Img(); asked.push(i); return i as never }, frame: (fn) => { setTimeout(fn, 16) }, status: async () => code,
      pack: async (list, size) => { calls.push(list.map((x) => x.id)); return new Map(list.filter((x) => x.id !== 'b').map((x) => [x.id, `blob:${x.id}?s=${size}`])) } })
    for (const [n, id] of ['a', 'b', 'c', 'd'].entries()) hold(k, id, 300 + n * 100)
    k.look(at(1), false); await settle()
    for (const i of asked.filter((i) => i.src.startsWith('blob:'))) await come(i)
    k.look(at(1), false); await settle()
    expect(calls.length).toBe(1)
    expect(asked.filter((i) => !i.src.startsWith('blob:')).map((i) => i.src)).toEqual([expect.stringContaining('/api/b')])
  })
})
