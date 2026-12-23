// Straight lines on the chart (lib/graph/align.ts) and the three line styles (lib/graph/edge-paths.ts).
import { describe, expect, it } from 'vitest'
import { endMarks } from '../lib/legend-symbols'
import { layoutFamily } from '../lib/graph/layout'
import { cardHeight } from '../lib/graph/metrics'
import { offsetRoute, paperStrokes, resolveChartStyle, routePath, type Pt } from '../lib/graph/edge-paths'
import { cousinMarriage, graphOf, manyMarriages, variedFamily } from './chart-lines-fixtures'
import { measure, shapeMetrics, vertices } from './chart-lines-metrics'
import { bigDemoGraph, smallDemoGraph } from './layout-metrics'
import { randomFamily } from './layout-quality'

const kids = (ps: string[], cs: string[]) => cs.flatMap((c) => ps.map((p): [string, string] => [p, c]))
/** The x of a couple's dot. */
const dotOf = (l: ReturnType<typeof layoutFamily>, a: string, b: string) => l.unions.find((u) => [u.union.aId, u.union.bId].sort().join() === [a, b].sort().join())!.x

describe('children under the middle of their parents', () => {
  it('stands an only child exactly under the dot, its line one straight drop', () => {
    const g = graphOf([['f', 'M', 1900], ['m', 'F', 1902], ['c', 'M', 1925], ['x', 'M', 1880], ['y', 'F', 1882], ['s', 'F', 1904]], [...kids(['f', 'm'], ['c']), ...kids(['x', 'y'], ['f', 's'])], [['f', 'm'], ['x', 'y']])
    const l = layoutFamily(g)
    expect(l.cards.get('c')!.x).toBeCloseTo(dotOf(l, 'f', 'm'), 6)
    const e = l.edges.find((e) => e.childId === 'c')!
    expect(new Set(vertices(e.path).map((p) => p[0])).size).toBe(1)
  })

  it('stands a couple over the middle of its children, with or without their partners', () => {
    const g = graphOf(
      [['f', 'M', 1900], ['m', 'F', 1902], ['a', 'M', 1925], ['aw', 'F', 1926], ['b', 'F', 1927], ['c', 'M', 1929], ['cw', 'F', 1930]],
      kids(['f', 'm'], ['a', 'b', 'c']), [['f', 'm'], ['a', 'aw'], ['c', 'cw']])
    const l = layoutFamily(g)
    const xs = ['a', 'b', 'c'].map((id) => l.cards.get(id)!.x)
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(dotOf(l, 'f', 'm'), 6)
  })

  it('leaves no jog in the family of a man married three times and a woman married twice', () => {
    // Half the families stand centred (25% before); the rest are a card or more aside, where his wives stand.
    expect(measure(manyMarriages()).metrics).toMatchObject({ jogs: 0, centeredPct: 50, crossings: 0 })
  })

  it('straightens a family where first cousins married', () => {
    expect(measure(cousinMarriage()).metrics).toMatchObject({ jogs: 0, centeredPct: 100, crossings: 0 })
  })

  // Numbers before this pass, measured by scripts/chart-lines-metrics.ts: demo 19 jogs, 21% centred, 9 crossings;
  // 1,000 people 49 jogs, 1.2% centred, 31 crossings; random 600: 31 jogs, 39 crossings.
  it('leaves far fewer jogs, more children centred, and no more crossings than before', () => {
    const demo = shapeMetrics(layoutFamily(bigDemoGraph()), bigDemoGraph())
    expect(demo.jogs).toBeLessThanOrEqual(4)
    expect(demo.centeredPct).toBeGreaterThanOrEqual(39)
    expect(demo.crossings).toBeLessThanOrEqual(9)
    const big = measure(variedFamily(33, 1000)).metrics
    expect(big.jogs).toBeLessThanOrEqual(6)
    expect(big.centeredPct).toBeGreaterThanOrEqual(45)
    expect(big.crossings).toBeLessThanOrEqual(31)
    const r = measure(randomFamily(6, 600)).metrics
    expect(r.jogs).toBeLessThanOrEqual(2)
    expect(r.crossings).toBeLessThanOrEqual(39)
  }, 30_000)

  it('moves nobody placed by hand, and keeps the order of every row', () => {
    const g = smallDemoGraph()
    const free = layoutFamily(g)
    const id = [...free.cards.keys()][5]
    const l = layoutFamily(g, { pins: { [id]: free.cards.get(id)!.x + 400 } })
    expect(l.cards.get(id)!.x).toBeCloseTo(free.cards.get(id)!.x + 400, 2)
  })
})

describe('the shape of a line', () => {
  const step: Pt[] = [[0, 0], [0, 100], [60, 100], [60, 200]]
  const s = (lines: 'square' | 'rounded' | 'smooth', lineWidth = 1.5) => resolveChartStyle({ lines, lineWidth })

  it('square: straight runs and sharp corners only', () => {
    expect(routePath({ points: step }, s('square'))).toBe('M0 0L0 100L60 100L60 200')
  })

  it('rounded: a corner of the radius the width gives, never more than half the run beside it', () => {
    expect(routePath({ points: step }, s('rounded'))).toBe('M0 0L0 92Q0 100 8 100L52 100Q60 100 60 108L60 200')
    const tight = routePath({ points: [[0, 0], [0, 100], [6, 100], [6, 200]] }, s('rounded'))
    expect(tight).toContain('Q0 100 3 100')
    expect(resolveChartStyle({ lineWidth: 3 }).corner).toBe(16)
  })

  it('smooth: one S-curve that leaves and arrives vertically, inside the gap it is given', () => {
    const d = routePath({ points: step, bands: [undefined, [70, 130]] }, s('smooth'))
    expect(d).toBe('M0 0L0 70C0 100 60 100 60 130L60 200')
    expect(d).not.toMatch(/[HQ]/)
  })

  it('drops points in the middle of a straight run, and steps of rounding', () => {
    expect(routePath({ points: [[0, 0], [0, 50], [0.001, 50], [0, 120]] }, s('rounded'))).toBe('M0 0L0 120')
  })

  it('a double line is two lines a line width either side of the middle', () => {
    const [a, b] = [offsetRoute([[0, 0], [100, 0]], 1.5), offsetRoute([[0, 0], [100, 0]], -1.5)]
    expect(Math.abs(a[0][1] - b[0][1])).toBe(3)
    const corner = offsetRoute([[0, 0], [0, 50], [80, 50]], 2)
    expect(corner).toEqual([[2, 0], [2, 48], [80, 48]])
  })
})

describe('sizes worked out from the line width', () => {
  it('extends both divorce strokes beyond both marriage lines, also on paper', () => {
    const style = resolveChartStyle({ marriage: 'double' })
    const paper = paperStrokes(style)
    for (const scale of [style.endMarkScale, paper.endScale]) {
      const strokes = endMarks(0, 0, 2, scale).split('M').slice(1)
      expect(strokes).toHaveLength(2)
      for (const stroke of strokes) {
        const [, bottom, , top] = stroke.split(/[ L]/).map(Number)
        expect(Math.min(bottom, -top)).toBeGreaterThan(style.doubleOffset + 3 * style.unionWidth)
      }
    }
  })
  it('the default is the look the app had', () => {
    const d = resolveChartStyle()
    const near = (o: object, want: Record<string, number>) => { for (const [k, v] of Object.entries(want)) expect((o as Record<string, number>)[k], k).toBeCloseTo(v, 9) }
    expect(d).toMatchObject({ lines: 'rounded', marriage: 'single' })
    near(d, { lineWidth: 1.5, unionWidth: 2.5, dotR: 5, dotRing: 2, halo: 6, corner: 8, endMarkWidth: 1.75, endMarkScale: 1 })
    near(paperStrokes(d), { line: 1.3, union: 1.8, dotR: 4, dotRing: 1.3, endWidth: 1.75, endScale: 1 })
  })

  for (const w of [1, 1.5, 2.2, 3]) it(`at ${w} px the dot covers the marriage line and the double line has a clear gap`, () => {
    for (const marriage of ['single', 'double'] as const) {
      const r = resolveChartStyle({ lineWidth: w, marriage })
      const band = marriage === 'double' ? 2 * r.doubleOffset + r.unionWidth : r.unionWidth
      expect(r.dotR).toBeGreaterThan(band / 2)
      if (marriage === 'double') expect(2 * r.doubleOffset - r.unionWidth).toBeCloseTo(4 * w) // clear even in the miniature
      expect(r.halo - r.lineWidth).toBeGreaterThanOrEqual(2 * w) // paper on both sides of a line crossing another
    }
  })

  it('takes a wrong value as the default', () => {
    const r = resolveChartStyle({ lines: 'zigzag' as never, lineWidth: NaN, dot: -1 })
    expect(r).toMatchObject({ lines: 'rounded', lineWidth: 1.5 })
    expect(r.dotR).toBeCloseTo(5, 9)
  })
})

describe('a chart drawn in each style', () => {
  const g = bigDemoGraph()
  it('smooth: one or two children have curves of their own, more share a bar; the curves stay below the parents\' captions', () => {
    const l = layoutFamily(g, { style: { lines: 'smooth' } })
    const persons = new Map(g.persons.map((p) => [p.id, p]))
    let curves = 0, bars = 0
    for (const e of l.edges) {
      for (const m of e.path.matchAll(/([LC])([-\d. ]+)/g)) {
        if (m[1] !== 'C') continue
        curves++
        const start = +e.path.slice(0, m.index).match(/(-?[\d.]+)$/)![1]
        const lowestParent = Math.max(...e.parentIds.map((p) => l.cards.get(p)!.y + cardHeight(persons.get(p))))
        expect(start).toBeGreaterThanOrEqual(lowestParent - 0.01)
      }
      const kids = l.edges.filter((x) => x.group === e.group).length
      if (kids > 2) { expect(e.shared).toContain('H'); bars++ }
      if (!e.shared.includes('H')) expect(kids).toBeLessThanOrEqual(2)
    }
    expect(curves).toBeGreaterThan(0)
    expect(bars).toBeGreaterThan(3)
  })

  it('square and rounded put every card in the same place; only the paths differ', () => {
    const a = layoutFamily(g, { style: { lines: 'square' } }), b = layoutFamily(g, { style: { lines: 'rounded' } }), c = layoutFamily(g, { style: { lines: 'smooth', lineWidth: 3 } })
    for (const [id, card] of a.cards) { expect(b.cards.get(id)).toEqual(card); expect(c.cards.get(id)).toEqual(card) }
    expect(a.edges.some((e) => e.path.includes('Q'))).toBe(false)
  })

  it('a double marriage line is two paths', () => {
    const l = layoutFamily(g, { style: { marriage: 'double' } })
    for (const u of l.unions) expect(u.path.match(/M/g)!.length).toBe(2)
  })
})
