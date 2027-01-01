import { describe, expect, it } from 'vitest'
import { CAPTION_W } from '../lib/graph/metrics'
import { layoutFamily, cardBox } from '../lib/graph/layout'
import { anchorShift, boxOf, nextView, touches, type Box } from '../lib/graph/visible'
import type { Graph } from '../lib/types'

const person = (id: string, sex: 'M' | 'F') => ({ id, sex, givenName: id, surname: '', birthYear: null }) as unknown as Graph['persons'][number]
const link = (parentId: string, childId: string) => ({ id: `${parentId}-${childId}`, parentId, childId, kind: 'birth', certainty: 'known' }) as unknown as Graph['parentChild'][number]
const union = (id: string, aId: string, bId: string) => ({ id, aId, bId, kind: 'marriage', certainty: 'known' }) as unknown as Graph['unions'][number]
/** Parents, three children, one of them with a family of their own, and a marriage across generations. */
const GRAPH: Graph = {
  persons: [person('p', 'M'), person('m', 'F'), person('a', 'M'), person('b', 'F'), person('c', 'M'), person('w', 'F'), person('g', 'M'), person('late', 'F')],
  parentChild: [link('p', 'a'), link('m', 'a'), link('p', 'b'), link('m', 'b'), link('p', 'c'), link('m', 'c'), link('a', 'g'), link('w', 'g')],
  unions: [union('u1', 'p', 'm'), union('u2', 'a', 'w'), union('u3', 'p', 'late')],
} as Graph

const screen = [1000, 800] as const
const view = (x: number, y: number, k: number, kept: Box | null = null) => nextView(kept, x, y, k, ...screen)

describe('anchoring a relayout', () => {
  it.each([0.65, 1, 1.5])('keeps the same screen point at zoom %s', (k) => {
    const before = { x: 120, y: -25 }, after = { x: -80, y: 275 }
    const pan = { x: -220, y: 160 }
    const shift = anchorShift(before, after, k)
    expect(pan.x + shift.x + k * after.x).toBeCloseTo(pan.x + k * before.x)
    expect(pan.y + shift.y + k * after.y).toBeCloseTo(pan.y + k * before.y)
  })
})

describe('what stays on the page', () => {
  it('keeps more than the screen, in chart coordinates', () => {
    const b = view(0, 0, 0.5)!
    expect(b[0]).toBeLessThan(0)
    expect(b[2]).toBeGreaterThan(2000)
  })

  it('a small pan changes nothing, a long one brings in more', () => {
    const b = view(0, 0, 1)!
    expect(view(-100, 50, 1, b)).toBeNull()
    expect(view(-900, 0, 1, b)).not.toBeNull()
  })

  it('zooming out needs more at once, zooming far in lets go of the rest', () => {
    const b = view(0, 0, 1)!
    const area = (r: Box) => (r[2] - r[0]) * (r[3] - r[1])
    const out = view(0, 0, 0.6, b)!
    const in_ = view(0, 0, 3, b)!
    // Zooming out widens the kept box; zooming in drops the far parts and keeps less.
    expect(area(out)).toBeGreaterThan(area(b))
    expect(area(in_)).toBeLessThan(area(b))
    expect(in_[0]).toBeGreaterThan(b[0])
    expect(in_[2]).toBeLessThan(b[2])
    expect(out[2]).toBeGreaterThan(b[2])
  })

  it('drops a distant overview during a deep pinch, but keeps the start of an animated jump', () => {
    const wide = view(0, 0, 0.025)!
    expect(nextView(wide, 0, 0, 0.05, ...screen, 'pinch')).toBeNull()
    expect(nextView(wide, 0, 0, 0.15, ...screen, 'pinch')).toEqual(view(0, 0, 0.15))
    expect(nextView(wide, 0, 0, 0.15, ...screen, true)).toBeNull()
  })

  it('keeps the live screen covered through repeated wheel or pinch zoom-out', () => {
    let k = 1, x = 0, y = 0, kept = view(x, y, k)!
    const anchor = { x: 730, y: 260 }
    for (const nextK of [0.8, 0.55, 0.3, 0.12, 0.03, 0.005]) {
      // Zoom around the pointer/finger, as a wheel or pinch gesture does.
      x = anchor.x - (anchor.x - x) * nextK / k
      y = anchor.y - (anchor.y - y) * nextK / k
      kept = view(x, y, nextK, kept) ?? kept
      const screen: Box = [-x / nextK, -y / nextK, (1000 - x) / nextK, (800 - y) / nextK]
      expect(kept[0]).toBeLessThanOrEqual(screen[0])
      expect(kept[1]).toBeLessThanOrEqual(screen[1])
      expect(kept[2]).toBeGreaterThanOrEqual(screen[2])
      expect(kept[3]).toBeGreaterThanOrEqual(screen[3])
      k = nextK
    }
  })

  it('touching includes the shared edge and nothing past it', () => {
    expect(touches([0, 0, 10, 10], [10, 10, 20, 20])).toBe(true)
    expect(touches([0, 0, 10, 10], [11, 0, 20, 10])).toBe(false)
  })

  it('every line and dot lies inside its box', () => {
    const l = layoutFamily(GRAPH)
    expect(l.edges.length).toBeGreaterThan(3)
    const numbers = (d: string) => [...d.matchAll(/([MLQ])([-\d.]+) ([-\d.]+)/g)].map((m) => [Number(m[2]), Number(m[3])])
    for (const e of l.edges) for (const [x, y] of [...numbers(e.path), ...numbers(e.shared), ...numbers(e.own)]) {
      expect(x).toBeGreaterThanOrEqual(e.box[0])
      expect(x).toBeLessThanOrEqual(e.box[2])
      expect(y).toBeGreaterThanOrEqual(e.box[1])
      expect(y).toBeLessThanOrEqual(e.box[3])
    }
    for (const u of l.unions) expect(touches(u.box, boxOf([[u.x, u.y]]))).toBe(true)
  })

  it('a card is kept while any of it could show', () => {
    const c = { id: 'a', x: 0, y: 0 }
    expect(touches(cardBox(c), [CAPTION_W / 2 - 1, 0, 500, 500])).toBe(true)
    expect(touches(cardBox(c), [CAPTION_W / 2 + 1, 0, 500, 500])).toBe(false)
  })
})
