import { describe, expect, it } from 'vitest'
import { tieKinds } from '../lib/genogram-ties'
import { alongSegment, layoutTies, pathSegments, tieAnchor, tieLegendOf, tieSwatch } from '../lib/graph/ties'
import { AVATAR_CY, CARD_W, cardHeight } from '../lib/graph/metrics'
import { layoutFamily, type Layout } from '../lib/graph/layout'
import type { Person, Tie } from '../lib/types'

const layout: Pick<Layout, 'cards' | 'unions'> = {
  cards: new Map([['a', { id: 'a', x: 0, y: 0 }], ['b', { id: 'b', x: 180, y: 0 }], ['c', { id: 'c', x: 280, y: 340 }]]), unions: [],
}
const kinds = new Map(tieKinds([]).map((k) => [k.id, k]))
const tie = (kind: string, other: Partial<Tie> = {}): Tie => ({ id: kind, aId: 'a', bId: 'b', kind, direction: 'mutual', ...other })
const coords = (d: string) => d.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
const number = '-?\\d+(?:\\.\\d+)?', point = `${number} ${number}`
const svgPath = new RegExp(`^(?:M${point}(?:(?:C${point} ${point} ${point})+|(?:L${point})+Z?))+$`)

/** A point along the first cubic of a tie's path, by parameter. */
const curvePoint = (d: string, t: number) => {
  const v = coords(d), cubics = (v.length - 2) / 6, i = Math.min(cubics - 1, Math.floor(t * cubics)), u = t * cubics - i
  const [x0, y0, x1, y1, x2, y2, x3, y3] = v.slice(i * 6, i * 6 + 8), w = 1 - u
  return { x: w ** 3 * x0 + 3 * w * w * u * x1 + 3 * w * u * u * x2 + u ** 3 * x3, y: w ** 3 * y0 + 3 * w * w * u * y1 + 3 * w * u * u * y2 + u ** 3 * y3 }
}

describe('relationship line geometry', () => {
  it('puts cross-row anchors at the sides facing each other', () => {
    const card = layout.cards.get('a')!
    for (const print of [false, true]) for (const dx of [-300, 300]) {
      const other = { id: 'other', x: dx, y: 250 }
      const p = tieAnchor(card, { x: dx, y: other.y + AVATAR_CY }, print)
      const q = tieAnchor(other, { x: 0, y: AVATAR_CY }, print)
      expect(Math.hypot(p.x, p.y - AVATAR_CY)).toBeCloseTo(34)
      expect(Math.hypot(q.x - dx, q.y - other.y - AVATAR_CY)).toBeCloseTo(34)
      expect(p.x * dx).toBeGreaterThan(0)
      expect((q.x - dx) * dx).toBeLessThan(0)
      expect(p.y).toBeGreaterThan(AVATAR_CY)
      expect(q.y).toBeLessThan(other.y + AVATAR_CY)
    }
  })

  it('uses the catalogue rail and dash settings and draws only applicable arrowheads', () => {
    expect(tieSwatch(kinds.get('close')!.line, 'mutual').strokes).toHaveLength(2)
    expect(tieSwatch(kinds.get('fused-conflict')!.line, 'mutual').strokes).toHaveLength(3)
    expect(tieSwatch(kinds.get('emotional-support')!.line, 'forward').strokes[0].dash).toEqual([7, 4])
    expect(tieSwatch(kinds.get('emotional-support')!.line, 'mutual').fills).toHaveLength(0)
    expect(tieSwatch(kinds.get('emotional-support')!.line, 'forward').fills).toHaveLength(1)
    expect(tieSwatch(kinds.get('codependence')!.line, 'mutual').fills).toHaveLength(2)
    expect(tieSwatch(kinds.get('patronage')!.line, 'forward').strokes).toHaveLength(2)
  })

  it('draws a tie straight between the edges of two portraits when nothing is in the way', () => {
    const [route] = layoutTies(layout, [tie('close')], kinds)
    expect(route.d).toBe('M34 34C71.33 34 108.67 34 146 34')
    expect(route.d).not.toMatch(/[HV]/)
    expect(Math.abs(route.mid.x - 90)).toBeLessThan(0.5)
    expect(Math.abs(route.mid.y - AVATAR_CY)).toBeLessThan(0.5)
  })

  it('bows a tie between partners clear of their union line and fans repeated ties apart', () => {
    const union = { union: { aId: 'a', bId: 'b' }, path: 'M35 34H145' } as Layout['unions'][number]
    const ties = [tie('close'), tie('conflict', { aId: 'b', bId: 'a' }), tie('emotional-support', { id: 'third', direction: 'forward' })]
    const routes = layoutTies({ ...layout, unions: [union] }, ties, kinds)
    expect(routes).toHaveLength(3)
    for (const pos of routes) {
      expect(pos.d).not.toMatch(/[HV]/)
      const points = Array.from({ length: 41 }, (_, i) => curvePoint(pos.d, i / 40))
      for (let i = 1; i < points.length; i++) {
        const heading = { x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y }
        expect(alongSegment(points[i], heading, [{ x: 35, y: 34 }, { x: 145, y: 34 }])).toBe(false)
      }
      expect(Math.min(...points.map((p) => p.x))).toBeGreaterThan(0)
      expect(Math.max(...points.map((p) => p.x))).toBeLessThan(180)
    }
    const heights = routes.map((r) => Math.round(r.mid.y))
    expect(new Set(heights).size).toBe(3)
    expect(Math.min(...heights.map((y, i) => heights.slice(i + 1).reduce((least, other) => Math.min(least, Math.abs(y - other)), Infinity)).slice(0, 2))).toBeGreaterThan(8)
  })

  it('goes round a third person in the way with one arc, with no right angle', () => {
    const cards = new Map([['a', { id: 'a', x: 0, y: 0 }], ['m', { id: 'm', x: 150, y: 170 }], ['b', { id: 'b', x: 300, y: 340 }]])
    const [route] = layoutTies({ cards, unions: [] }, [tie('conflict', { bId: 'b' })], kinds)
    expect(route.d).not.toMatch(/[HVL]/)
    expect(route.d.match(/C/g)).toHaveLength(1)
    for (let i = 0; i <= 40; i++) {
      const p = curvePoint(route.d, i / 40)
      expect(p.x > 150 - CARD_W / 2 && p.x < 150 + CARD_W / 2 && p.y > 170 && p.y < 170 + cardHeight(undefined)).toBe(false)
    }
    const [x, y] = coords(route.d), values = coords(route.d)
    expect(Math.hypot(x, y - AVATAR_CY)).toBeCloseTo(34, 0)
    expect(Math.hypot(values.at(-2)! - 300, values.at(-1)! - 340 - AVATAR_CY)).toBeCloseTo(34, 0)
  })

  it('never lies along a union or a parent line of a real family', () => {
    const person = (id: string, sex: 'M' | 'F'): Person => ({ id, givenName: id, surname: 'Test', sex, birthDate: '1900', deathDate: '', living: false } as unknown as Person)
    const people = ['gf', 'gm', 'f', 'm', 'c1', 'c2', 'c3', 'u'].map((id, i) => person(id, i % 2 ? 'F' : 'M'))
    const unions = [['gf', 'gm'], ['f', 'm']].map(([aId, bId], i) => ({ id: `u${i}`, aId, bId, kind: 'marriage', startDate: '', endDate: '' }))
    const link = (parentId: string, childId: string) => ({ id: `${parentId}>${childId}`, parentId, childId, kind: 'birth', certainty: 'sure' })
    const family = layoutFamily({ persons: people, unions, parentChild: [link('gf', 'f'), link('gm', 'f'), link('gf', 'u'), link('gm', 'u'), ...['c1', 'c2', 'c3'].flatMap((c) => [link('f', c), link('m', c)])] } as never)
    const ids = [...family.cards.keys()]
    const pairs: Tie[] = []
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push(tie('close', { id: `${ids[i]}-${ids[j]}`, aId: ids[i], bId: ids[j] }), tie('conflict', { id: `${ids[i]}-${ids[j]}-2`, aId: ids[i], bId: ids[j] }))
    const routes = layoutTies(family, pairs, kinds)
    expect(routes.length).toBe(pairs.length)
    const structure = [...family.unions.map((u) => u.path), ...family.edges.map((e) => e.path)].flatMap(pathSegments)
    expect(structure.length).toBeGreaterThan(10)
    let along = 0
    for (const pos of routes) {
      expect(pos.d).not.toMatch(/[HV]/)
      const points = Array.from({ length: 61 }, (_, i) => curvePoint(pos.d, i / 60))
      for (let i = 1; i < points.length; i++) {
        const heading = { x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y }
        if (structure.some((seg) => alongSegment(points[i], heading, seg))) along++
      }
    }
    expect(along).toBe(0)
  })

  it('emits valid, bounded rails, fills and stubs for every catalogue kind', () => {
    for (const [kind] of kinds) {
      const routes = layoutTies(layout, [tie(kind), tie(kind, { id: 'long', bId: 'c', direction: 'forward' }), tie(kind, { id: 'stub', bId: 'away', direction: 'forward' })], kinds)
      expect(routes).toHaveLength(3)
      for (const pos of routes) {
        const paths = [...pos.strokes.map((s) => s.d), ...pos.fills]
        expect(paths.length).toBeGreaterThan(0)
        for (const d of [pos.d, ...paths]) expect(d).toMatch(svgPath)
        for (const d of paths.filter((d) => !d.includes('C'))) {
          const values = coords(d)
          for (let i = 0; i < values.length; i += 2) {
            expect(values[i]).toBeGreaterThan(pos.box[0]); expect(values[i]).toBeLessThan(pos.box[2])
            expect(values[i + 1]).toBeGreaterThan(pos.box[1]); expect(values[i + 1]).toBeLessThan(pos.box[3])
          }
        }
      }
      expect(routes[2].stub?.missing).toBe('away')
      const [x, y] = coords(routes[2].d), at = routes[2].stub!.at
      expect(Math.hypot(x - at.x, y - at.y)).toBeCloseTo(56, 1)
      expect(tieLegendOf(routes)[0]).toMatchObject({ count: 3, direction: 'forward' })
    }
    expect(layoutTies(layout, [tie('close', { bId: 'away' })], kinds, { knownPeople: new Set(layout.cards.keys()) })).toEqual([])
    expect(layoutTies(layout, [tie('close', { aId: 'away', bId: 'also-away' })], kinds)).toEqual([])
  })
})
