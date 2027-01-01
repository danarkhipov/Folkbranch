import { afterEach, expect, it, vi } from 'vitest'
import { onMorph, wantMorph } from '../components/map/map-chronicle-morph'
import type { Stage } from '../lib/chronicle'
import { activateApiTransport } from '../lib/api-transport'

class FakeWorker {
  static last: FakeWorker
  messages: { type: string; id?: number }[] = []
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  terminate = vi.fn()
  url: string | URL
  constructor(url: string | URL) { this.url = url; FakeWorker.last = this }
  postMessage(message: { type: string; id?: number }) { this.messages.push(message) }
  ready() { this.onmessage?.({ data: { type: 'ready' } }) }
}
afterEach(() => vi.unstubAllGlobals())

it('releases old moves while scrubbing and stops the worker when the map closes', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const off = onMorph(() => {})
  const stage = (year: number): Stage => ({ at: String(year), year, outline: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } })
  const stages = Array.from({ length: 10 }, (_, i) => stage(1900 + i))
  for (let i = 0; i < 9; i++) wantMorph(stages[i], stages[i + 1], 1, [])
  const worker = FakeWorker.last
  worker.ready()
  const first = worker.messages.find((m) => m.type === 'want')!
  expect(worker.messages).toContainEqual({ type: 'drop', id: first.id })
  off()
  expect(worker.terminate).toHaveBeenCalledOnce()
})

it('loads the built worker URL in the static browser demo', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const release = activateApiTransport(async () => null)
  const off = onMorph(() => {})
  try {
    const stage = (year: number): Stage => ({ at: String(year), year, outline: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } })
    wantMorph(stage(1900), stage(1901), 1, [])
    expect(FakeWorker.last.url).toBe('/browser-demo/map-chronicle.worker.js')
  } finally {
    off()
    release()
  }
})
