// The portraits of an exported chart (lib/export/chart.ts): everyone who has one is drawn with it, also when the preview is
// begun again and again, and every picture made for a drawing is let go once that drawing is over, cancelled or not.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Person } from '../lib/types'

/** As a browser's: a copy is taken from an open one at the moment it is asked for, and a closed one refuses. */
class Bitmap {
  static open = new Set<Bitmap>()
  closed = false
  of: string
  constructor(of: string) { this.of = of; Bitmap.open.add(this) }
  close() { this.closed = true; Bitmap.open.delete(this) }
}
type Job = { portraits: Map<string, Bitmap>; input: { marks?: { byPerson: Map<string, { shown: { picture: Bitmap }[] }> } } }
let drawn: (job: Job, signal: AbortSignal) => Promise<unknown>
let wait: (p: Person) => Promise<void>
vi.mock('../lib/export/render', () => ({ render: (job: Job, _on: unknown, signal: AbortSignal) => drawn(job, signal) }))
vi.mock('../lib/portrait', () => ({
  portraitSource: (p: Person, photos: boolean) => `${p.id}${photos && p.avatarMediaId ? ' photo' : ''}`,
  squarePortrait: async (p: Person, _px: number, photos: boolean, turn?: () => Promise<void>) => { await wait(p); await turn?.(); return `${p.id}${photos && p.avatarMediaId ? ' photo' : ' drawn'}` },
}))

import { exportChart, type ChartExport } from '../lib/export/chart'
import { createPortraitCache } from '../lib/export/portrait-cache'

const family = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, givenName: `P${i}`, avatarMediaId: i % 2 ? `m${i}` : null }) as unknown as Person)
const picture = (persons: Person[], scale: number, marks?: unknown) => ({
  kind: 'picture', input: { layout: { cards: new Map(persons.map((p) => [p.id, {}])), bounds: { w: 100, h: 100 }, style: {} }, persons, scale, hiddenLabel: '', marks },
}) as unknown as ChartExport
const run = (chart: ChartExport, more: { signal?: AbortSignal; cache?: ReturnType<typeof createPortraitCache>; onPhase?: () => void } = {}) =>
  exportChart(chart, { photos: true, signal: more.signal ?? new AbortController().signal, onPhase: more.onPhase ?? (() => {}), cache: more.cache })
const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

beforeEach(() => {
  Bitmap.open.clear()
  wait = () => Promise.resolve()
  drawn = async () => ({ blob: new Blob() })
  vi.stubGlobal('ImageBitmap', Bitmap)
  vi.stubGlobal('createImageBitmap', async (from: string | Bitmap) => {
    if (from instanceof Bitmap && from.closed) throw new DOMException('closed', 'InvalidStateError')
    const made = new Bitmap(from instanceof Bitmap ? from.of : from)
    await later(1)
    return made
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('nobody loses their portrait', () => {
  it('a drawing begun while a cancelled one was still loading draws everyone, photos as photos', async () => {
    const persons = family(12), cache = createPortraitCache()
    wait = () => later(40)
    const first = new AbortController()
    const cancelled = run(picture(persons, 1), { signal: first.signal, cache }).catch((e) => e.constructor.name)
    await later(10)
    first.abort()
    const seen = new Map<string, string>()
    drawn = async (job) => { for (const [id, b] of job.portraits) { expect(b.closed).toBe(false); seen.set(id, b.of) } return { blob: new Blob() } }
    await run(picture(persons, 1), { cache })
    expect(await cancelled).toBe('ExportCancelled')
    expect(Object.fromEntries(seen)).toEqual(Object.fromEntries(persons.map((p) => [p.id, `${p.id} ${p.avatarMediaId ? 'photo' : 'drawn'}`])))
    cache.clear()
  })
  it('a close-up past what the cache may hold draws everyone, and the cache stays within its room', async () => {
    const persons = family(60), cache = createPortraitCache()
    wait = (p) => later(Number(p.id.slice(1)) % 5)
    let seen = 0
    drawn = async (job) => { seen = [...job.portraits.values()].filter((b) => !b.closed).length; return { blob: new Blob() } }
    // Two drawings of one family at sizes that push each other out.
    await Promise.all([run(picture(persons, 20), { cache }), run(picture(persons, 21), { cache })])
    expect(seen).toBe(60)
    await later(50)
    expect(cache.count()).toBeLessThan(60)
    expect(Bitmap.open.size).toBe(cache.count())
    cache.clear()
    await later(5)
    expect(Bitmap.open.size).toBe(0)
  })
})

describe('what a drawing made is let go with it', () => {
  const marks = () => ({ byPerson: new Map([['p0', { shown: [{ picture: 'icon-a' }, { picture: 'icon-b' }] }]]), legend: null })
  it('after a finished drawing, its marker pictures too', async () => {
    let icons = 0
    drawn = async (job) => { icons = job.input.marks!.byPerson.get('p0')!.shown.filter((m) => !m.picture.closed).length; return { blob: new Blob() } }
    await run(picture(family(6), 1, marks()))
    expect(icons).toBe(2)
    expect(Bitmap.open.size).toBe(0)
  })
  it('after a drawing that failed or was cancelled while it was drawn', async () => {
    drawn = async () => { throw new Error('out-of-room') }
    await expect(run(picture(family(6), 1, marks()))).rejects.toThrow('out-of-room')
    expect(Bitmap.open.size).toBe(0)
  })
  it('after one cancelled while the portraits were made, those still on their way included; what the preview keeps stays', async () => {
    for (const cache of [undefined, createPortraitCache()]) {
      const persons = family(30), stop = new AbortController()
      wait = (p) => later(Number(p.id.slice(1)) * 2)
      let counted = 0
      await expect(run(picture(persons, 1), { signal: stop.signal, cache, onPhase: () => { if (++counted === 8) stop.abort() } })).rejects.toThrow()
      await later(100)
      const keeps = cache?.count() ?? 0
      expect(Bitmap.open.size).toBe(keeps)
      if (cache) expect(keeps).toBeGreaterThan(0)
      cache?.clear()
      await later(5)
      expect(Bitmap.open.size).toBe(0)
    }
  })
})
